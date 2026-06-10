#!/bin/bash
# AISDLC Pipeline Runner
# Double-click this file to run the pipeline in Terminal

cd "$(dirname "$0")"

echo "================================================"
echo "  AISDLC - AI-Powered SDLC Pipeline"
echo "================================================"
echo ""

# Install dependencies if needed
echo "Checking dependencies..."
pip install -r requirements.txt -q

echo ""
echo "Starting pipeline in mock mode..."
echo ""

python pipeline.py --mock

echo ""
echo "Pipeline complete. Press any key to close."
read -n 1
