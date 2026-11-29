/**
 * Links to a label in the NIH Dietary Supplement Label Database. Kept free of
 * server-only imports so the list can link to a saved product's label.
 */
const API_S3 = "https://api.ods.od.nih.gov/dsld/s3";

/** The public page for a label, which shows the scanned label image. */
export function labelPageUrl(id: string | number): string {
  return `https://dsld.od.nih.gov/label/${id}`;
}

/** DSLD's scan of the printed label: a small strip thumbnail and the full-size PDF. */
export function labelImageUrls(id: string | number): { thumbnail: string; full: string } {
  return { thumbnail: `${API_S3}/pdf/thumbnails/${id}.jpg`, full: `${API_S3}/pdf/${id}.pdf` };
}

/** This app's own copy of the scan as a plain image, which the label viewer can turn and zoom. */
export function labelScanUrl(id: string | number): string {
  return `/api/labels/${id}/image`;
}
