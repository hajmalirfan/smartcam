#!/usr/bin/env bash
# Render build script for the SmartEye backend.
set -euo pipefail

python -m pip install --upgrade pip
pip install -r requirements.txt

# mediapipe depends on opencv-contrib-python, whose Linux wheel needs libGL
# (not installed on Render's native Python image). Replace it with the
# headless OpenCV wheel already listed in requirements.txt so `import cv2`
# works without system packages.
pip uninstall -y opencv-contrib-python opencv-python || true
pip install --force-reinstall --no-deps "opencv-python-headless>=4.10"
