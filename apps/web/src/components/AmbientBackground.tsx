/** Subtle, GPU-friendly colour field shared by every surface. */
export function AmbientBackground() {
  return (
    <div className="bg-blob" aria-hidden>
      <span className="blob blob-1" />
      <span className="blob blob-2" />
      <span className="blob blob-3" />
    </div>
  );
}
