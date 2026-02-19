from fastapi import FastAPI, UploadFile, File, Form
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pillow_heif import register_heif_opener
import pillow_avif  # AVIF support auto-registered
import os
import uuid
import zipfile
import shutil

# =========================
# REGISTER PLUGINS
# =========================
register_heif_opener()  # HEIC/HEIF support

# =========================
# INIT APP
# =========================
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# =========================
# PATHS
# =========================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
OUTPUT_DIR = os.path.join(BASE_DIR, "outputs")

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)

# =========================
# SUPPORTED FORMATS
# =========================
SUPPORTED_FORMATS = {
    "jpg": "JPEG",
    "jpeg": "JPEG",
    "png": "PNG",
    "webp": "WEBP",
    "bmp": "BMP",
    "tiff": "TIFF",
    "gif": "GIF",
    "avif": "AVIF",
    "heic": "HEIF",
    "heif": "HEIF"
}

# =========================
# HELPER FUNCTION
# =========================
def convert_image(input_path: str, output_ext: str) -> str:
    pil_format = SUPPORTED_FORMATS.get(output_ext.lower())
    if pil_format is None:
        raise ValueError(f"Unsupported output format: {output_ext}")

    with Image.open(input_path) as image:

        if pil_format in ["JPEG", "HEIF", "AVIF"]:
            image = image.convert("RGB")

        # 🔥 Preserve original filename
        original_name = os.path.basename(input_path)
        base_name = os.path.splitext(original_name)[0]

        output_name = f"{base_name}.{output_ext}"
        output_path = os.path.join(OUTPUT_DIR, output_name)

        # 🔥 Handle duplicate names safely
        counter = 1
        while os.path.exists(output_path):
            output_name = f"{base_name}_{counter}.{output_ext}"
            output_path = os.path.join(OUTPUT_DIR, output_name)
            counter += 1

        if pil_format == "HEIF":
            image.save(output_path, format="HEIF", quality=90)

        elif pil_format == "AVIF":
            image.save(output_path, format="AVIF", quality=90)

        else:
            image.save(output_path, format=pil_format)

    return output_path


# =========================
# SINGLE IMAGE CONVERT
# =========================
@app.post("/convert")
async def convert(file: UploadFile = File(...), format: str = Form(...)):
    try:
        filename = f"{uuid.uuid4()}_{file.filename}"
        file_path = os.path.join(UPLOAD_DIR, filename)

        # Save uploaded file
        with open(file_path, "wb") as f:
            f.write(await file.read())

        # Check if uploaded file is a zip
        if zipfile.is_zipfile(file_path):
            with zipfile.ZipFile(file_path, "r") as zip_ref:
                extract_dir = os.path.join(UPLOAD_DIR, f"temp_{uuid.uuid4()}")
                os.makedirs(extract_dir, exist_ok=True)
                zip_ref.extractall(extract_dir)

                # Convert all images inside ZIP
                converted_files = []
                for root, _, files in os.walk(extract_dir):
                    for f_name in files:
                        in_file = os.path.join(root, f_name)
                        try:
                            base_name = os.path.splitext(f_name)[0]
                            output_name = f"{base_name}.{format}"
                            temp_output_path = os.path.join(UPLOAD_DIR, output_name)
                            with Image.open(in_file) as image:
                                if format.lower() in ["jpg", "jpeg", "heif", "avif"]:
                                    image = image.convert("RGB")
                                image.save(temp_output_path, SUPPORTED_FORMATS[format.lower()])

                            converted_files.append(temp_output_path)

                        except Exception as e:
                            print("Skipped File:", in_file, "Error:", e)
                        continue


                # Make a ZIP of converted images
                zip_output = os.path.join(OUTPUT_DIR, f"{uuid.uuid4()}.zip")
                with zipfile.ZipFile(zip_output, "w") as zipf:
                    for c in converted_files:
                        zipf.write(c, arcname=os.path.basename(c))

                shutil.rmtree(extract_dir)
                return FileResponse(zip_output, filename="converted_images.zip")

        # If normal image
        output_path = convert_image(file_path, format)
        return FileResponse(output_path, filename=os.path.basename(output_path))

    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=400)

# =========================
# BATCH CONVERT (MULTIPLE FILES)
# =========================
@app.post("/convert-all")
async def convert_all(files: list[UploadFile] = File(...), formats: list[str] = Form(...)):
    try:
        if len(files) != len(formats):
            return JSONResponse({"error": "Files and formats count mismatch"}, status_code=400)

        zip_name = os.path.join(OUTPUT_DIR, f"{uuid.uuid4()}.zip")
        with zipfile.ZipFile(zip_name, "w") as zipf:
            for idx, file in enumerate(files):
                filename = f"{uuid.uuid4()}_{file.filename}"
                file_path = os.path.join(UPLOAD_DIR, filename)
                with open(file_path, "wb") as f:
                    f.write(await file.read())

                # Check for ZIPs inside batch
                if zipfile.is_zipfile(file_path):
                    with zipfile.ZipFile(file_path, "r") as zip_ref:
                        extract_dir = os.path.join(UPLOAD_DIR, f"temp_{uuid.uuid4()}")
                        os.makedirs(extract_dir, exist_ok=True)
                        zip_ref.extractall(extract_dir)

                        for root, _, files_inside in os.walk(extract_dir):
                            for f_name in files_inside:
                                in_file = os.path.join(root, f_name)
                                try:
                                    out_file = convert_image(in_file, formats[idx])
                                    zipf.write(out_file, arcname=os.path.basename(out_file))
                                except Exception:
                                    continue
                        shutil.rmtree(extract_dir)
                else:
                    out_file = convert_image(file_path, formats[idx])
                    zipf.write(out_file, arcname=os.path.basename(out_file))

        return FileResponse(zip_name, filename="converted_images.zip")

    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=400)
