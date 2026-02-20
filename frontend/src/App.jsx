import React, { useState } from "react";
import Swal from "sweetalert2";
import "./App.css";

const SUPPORTED_FORMATS = [
  "webp", "png", "jpg", "jpeg", "bmp", "tiff", "gif", "heic", "heif", "avif"
];

function App() {
  const [images, setImages] = useState([]);
  const [zipFormat, setZipFormat] = useState("webp");
  const [zipLoading, setZipLoading] = useState(false);

  /* =========================
     HANDLE FILES
  ========================== */
  const handleFiles = (fileList) => {
    const all = Array.from(fileList);

    const validFiles = [];
    const unsupported = [];
    const zipFiles = [];

    all.forEach((file) => {
      const isSupportedImage = SUPPORTED_FORMATS.some((ext) =>
        file.name.toLowerCase().endsWith("." + ext)
      );
      const isZip = file.name.toLowerCase().endsWith(".zip");

      if (!isSupportedImage && !isZip) {
        unsupported.push(file.name);
        return;
      }

      if (isZip) zipFiles.push(file.name);

      const isDuplicate = images.some(
        (img) => img.file.name === file.name && img.file.size === file.size
      );

      if (!isDuplicate) {
        validFiles.push({
          file,
          format: "webp",
          loading: false,
          isZip: isZip, // mark ZIP files
        });
      }
    });

    // Alert unsupported files
    if (unsupported.length > 0) {
      Swal.fire({
        icon: "error",
        title: "Unsupported Files",
        html: `
          <p>The following files are not supported (only ZIP allowed if not an image):</p>
          <ul style="text-align:left;">
            ${unsupported.map((f) => `<li>${f}</li>`).join("")}
          </ul>
          <p>Supported formats: ${SUPPORTED_FORMATS.join(", ")}, and ZIP files.</p>
        `,
      });
    }

    setImages((prev) => [...prev, ...validFiles]);
  };

  /* =========================
     DRAG SUPPORT (FOLDER)
  ========================== */
  const handleDrop = async (e) => {
    e.preventDefault();
    const items = e.dataTransfer.items;
    if (!items) {
      handleFiles(e.dataTransfer.files);
      return;
    }

    const collected = [];

    const traverse = (item) =>
      new Promise((resolve) => {
        if (item.isFile) {
          item.file((file) => {
            collected.push(file);
            resolve();
          });
        } else if (item.isDirectory) {
          const reader = item.createReader();
          reader.readEntries(async (entries) => {
            await Promise.all(entries.map(traverse));
            resolve();
          });
        }
      });

    const promises = [];
    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry();
      if (entry) promises.push(traverse(entry));
    }

    await Promise.all(promises);
    handleFiles(collected);
  };

  /* =========================
     REMOVE
  ========================== */
  const removeImage = (index) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  /* =========================
     UPDATE FORMAT
  ========================== */
  const updateFormat = (index, format) => {
    setImages((prev) =>
      prev.map((img, i) => (i === index ? { ...img, format } : img))
    );
  };

  /* =========================
     CONVERT SINGLE
  ========================== */
  const convertSingle = async (index) => {
    const img = images[index];

    setImages((prev) =>
      prev.map((i, idx) => (idx === index ? { ...i, loading: true } : i))
    );

    const formData = new FormData();
    formData.append("file", img.file);
    formData.append("format", img.format);

    try {
      const res = await fetch("http://127.0.0.1:8000/convert", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) throw new Error();

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = img.file.name.toLowerCase().endsWith(".zip")
        ? "converted_images.zip"
        : img.file.name.replace(/\.[^/.]+$/, "") + "." + img.format;
      a.click();

      Swal.fire("Success!", "Image converted successfully.", "success");
    } catch {
      Swal.fire("Error", "Conversion failed.", "error");
    } finally {
      setImages((prev) =>
        prev.map((i, idx) => (idx === index ? { ...i, loading: false } : i))
      );
    }
  };

  /* =========================
     DOWNLOAD ALL
  ========================== */
  const downloadAll = async () => {
    setZipLoading(true);

    const formData = new FormData();
    images.forEach((img) => {
      formData.append("files", img.file);
      formData.append("formats", zipFormat);
    });

    try {
      const res = await fetch("http://127.0.0.1:8000/convert-all", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) throw new Error();

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "converted_images.zip";
      a.click();

      Swal.fire("Success!", "ZIP downloaded.", "success");
    } catch (err) {
      Swal.fire("Error", "ZIP creation failed.", "error");
    } finally {
      setZipLoading(false);
    }
  };

  /* =========================
     UI
  ========================== */
  return (
    <div className="min-h-screen from-blue-50 via-blue-50 to-indigo-100">
      {/* Header */}
      <header className="text-center py-16">
        <h1 className="text-6xl font-bold text-blue-900">Image Converter</h1>
        <p className="text-2xl text-gray-600 mt-4">
          Convert and optimize your images in multiple formats
        </p>
      </header>

      <main className="max-w-6xl mx-auto px-4 pb-16">
        {/* Upload Box */}
        <div
          className="border-3 border-dashed border-blue-300 rounded-3xl bg-white p-12 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50 hover:shadow-xl transition"
          onClick={() => document.getElementById("fileInput").click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
          <input
            type="file"
            id="fileInput"
            multiple
            accept="image/*,.zip"
            directory=""
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <p className="text-2xl font-bold text-blue-900">
            Drag & Drop Images or Click to Upload
          </p>
        </div>

        {/* ZIP Controls */}
        {images.length > 0 && (
          <div className="sticky top-4 z-20 bg-white rounded-2xl shadow-lg p-6 mt-8 flex justify-between items-center border-l-4 border-blue-600">
            <div>
              <span className="font-bold mr-3">Download all as:</span>
              <select
                value={zipFormat}
                onChange={(e) => setZipFormat(e.target.value)}
                className="border rounded px-3 py-2"
              >
                {SUPPORTED_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-3">
              <button
                onClick={downloadAll}
                disabled={zipLoading}
                className={`px-6 py-2 rounded-lg text-white flex items-center gap-2 ${
                  zipLoading
                    ? "bg-blue-400 cursor-not-allowed"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {zipLoading ? (
                  <>
                    <div className="spinner"></div>
                    Downloading ZIP...
                  </>
                ) : (
                  "Download ZIP"
                )}
              </button>

              <button
                onClick={() => setImages([])}
                className="bg-red-500 text-white px-6 py-2 rounded-lg hover:bg-red-600"
              >
                Clear All
              </button>
            </div>
          </div>
        )}

        {/* Image Grid */}
        {images.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
            {images.map((img, index) => (
              <div
                key={index}
                className={`bg-white rounded-2xl shadow-md overflow-hidden border ${
                  img.isZip ? "border-yellow-400 border-4" : "border"
                }`}
              >
              <div className="relative h-48 bg-gray-100">
                {!img.isZip ? (
                <img
                src={URL.createObjectURL(img.file)}
                alt={img.file.name} 
                className="w-full h-full object-cover"
              />
              ) : (
              <div className="flex items-center justify-center h-full text-gray-500 font-bold">
                ZIP File
              </div>
              )}
                  {img.isZip && (
                    <span className="absolute top-2 right-2 bg-yellow-400 text-white px-2 py-1 rounded-lg text-xs font-bold">
                      ZIP
                    </span>
                  )}
                </div>

                <div className="p-5 flex flex-col gap-4">
                  <p className="font-bold truncate text-sm">{img.file.name}</p>

                  <select
                    value={img.format}
                    onChange={(e) => updateFormat(index, e.target.value)}
                    disabled={img.loading || img.isZip} // disable format for ZIP
                    className="border rounded px-3 py-2"
                  >
                    {SUPPORTED_FORMATS.map((f) => (
                      <option key={f} value={f}>
                        {f.toUpperCase()}
                      </option>
                    ))}
                  </select>

                  <div className="flex gap-3">
                    <button onClick={() => convertSingle(index)} disabled={img.loading}
                      className="flex-1 bg-blue-600 text-white py-2 rounded-lg"
                    >
                    {img.loading ? (
                      <div className="flex items-center justify-center gap-2">
                      <div className="spinner"></div>
                        Converting...
                      </div>
                    ) : (
                      img.isZip ? "Convert ZIP" : "Convert"
                    )}
                    </button>
                    <button
                      onClick={() => removeImage(index)}
                      className="bg-red-500 text-white px-4 rounded-lg"
                    >
                      X
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-16 mt-8 bg-white rounded-2xl border-dashed border-2 border-blue-300">
            <p className="text-4xl mb-4">📁</p>
            <p className="text-gray-500 font-semibold">No images uploaded yet</p>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
