# Book Barcode Maker

A simple, browser-only barcode generator for staff use. It accepts any valid 13-digit EAN plus ISBN-10 numbers, validates the check digit, converts ISBN-10 to ISBN-13, and downloads a scannable EAN-13 barcode as a 2 × 1.25 inch, 300 DPI PNG.

No ISBN data is sent anywhere; everything runs in the browser.

## Use locally

Open `index.html` in a browser. No installation or build step is required.

## Publish with GitHub Pages

1. Create a GitHub repository and add these files.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the `main` branch and `/ (root)`, then save.

GitHub will provide the public link after the first deployment.

## Print guidance

The downloaded PNG is 600 × 375 pixels with 300 DPI metadata. Print it at **100% / actual size** for a 2 × 1.25 inch label. Keep the white margins intact, and avoid resizing or stretching it.
