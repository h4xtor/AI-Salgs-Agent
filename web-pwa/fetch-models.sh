#!/usr/bin/env bash
# Download only vendor model assets. No test photos or user data are accessed.
set -euo pipefail
out=${1:-web-pwa/dist/assets}
download() {
  local url=$1 file=$2 digest=$3 tmp
  mkdir -p "$(dirname "$out/$file")"
  tmp=$(mktemp "$out/$file.XXXXXX")
  if curl --proto '=https' --tlsv1.2 --fail --location --silent --show-error "$url" -o "$tmp" &&
     printf '%s  %s\n' "$digest" "$tmp" | sha256sum --check --status; then
    mv "$tmp" "$out/$file"
  else
    rm -f "$tmp"; printf 'Model download or SHA-256 verification failed: %s\n' "$file" >&2; return 1
  fi
}
paddle=https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0
download "$paddle/PP-OCRv6_small_det_onnx_infer.tar" det.tar d218f6fbf0f1c23d2161bd6ac7f5eaa6104fa89955c09290497e31008e2618e4
download "$paddle/PP-OCRv6_small_rec_onnx_infer.tar" rec.tar d267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1
download "https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/main/eng.traineddata" tess-best/eng.traineddata 8280aed0782fe27257a68ea10fe7ef324ca0f8d85bd2fd145d1c2b560bcb66ba
