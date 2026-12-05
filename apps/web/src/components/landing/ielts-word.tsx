// "IELTS" on the landing page: always bold red, so the exam stands out wherever it's named.
export const IELTS_RED = "#d32f2f";

export function IeltsWord() {
  return (
    <strong className="font-bold" style={{ color: IELTS_RED }}>
      IELTS
    </strong>
  );
}
