interface UploadScreenProps {
  onChoose: () => void;
  onFile: (file: File) => void;
  error?: string;
}

export default function UploadScreen({ onChoose, onFile, error }: UploadScreenProps) {
  return (
    <main
      className="upload-screen"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      <header className="landing-header"><div className="brand-mark"><span /><span /><span /></div><span>Aperiodic Studio</span><em>Local-only image tool</em></header>
      <div className="landing-grid">
        <section className="landing-copy">
          <p className="eyebrow">Pixels, reconsidered</p>
          <h1>Build an image from geometry that never repeats.</h1>
          <p className="lede">Replace the square grid with Penrose rhombs, Ammann–Beenker tiles, or the chiral Spectre. From across the room it is your image. Up close, it becomes a tiling.</p>
          <button className="primary-button" type="button" onClick={onChoose}>Choose an image <span>↗</span></button>
          <p className="drop-note">or drop one anywhere · PNG, JPEG, WebP, GIF, AVIF</p>
          {error && <p className="landing-error" role="alert">{error}</p>}
        </section>
        <section className="landing-art" aria-label="Aperiodic tile illustration">
          <svg viewBox="0 0 620 560" role="img">
            <defs><clipPath id="art-frame"><rect x="18" y="18" width="584" height="524" rx="5"/></clipPath></defs>
            <g clipPath="url(#art-frame)">
              <rect width="620" height="560" fill="#d8ff59"/>
              <path d="M-30 80 86 15l83 111-101 90Z" fill="#ff6a47"/><path d="m86 15 142-52 53 115-112 48Z" fill="#20211c"/><path d="m169 126 112-48 64 92-104 78Z" fill="#f0e9dd"/><path d="m281 78 132-24 46 111-114 5Z" fill="#7aa5ff"/><path d="m413 54 107-73 109 112-170 72Z" fill="#ff6a47"/>
              <path d="m-20 240 88-24 77 116-132 55Z" fill="#7aa5ff"/><path d="m68 216 101-90 72 122-96 84Z" fill="#eee8db"/><path d="m241 248 104-78 70 91-86 95Z" fill="#20211c"/><path d="m345 170 114-5 32 133-76-37Z" fill="#d8ff59"/><path d="m459 165 170-72-3 172-135 33Z" fill="#f0e9dd"/>
              <path d="m13 387 132-55 91 79-92 132H-5Z" fill="#20211c"/><path d="m145 332 96-84 88 108-93 55Z" fill="#ff6a47"/><path d="m329 356 86-95 76 37-25 123Z" fill="#7aa5ff"/><path d="m491 298 135-33 9 156-169 0Z" fill="#20211c"/><path d="m236 411 93-55 137 65-62 142-122 7Z" fill="#f0e9dd"/>
              <g fill="none" stroke="#171813" strokeWidth="4" opacity=".8"><path d="M-30 80 86 15l83 111-101 90Z"/><path d="m169 126 112-48 64 92-104 78Z"/><path d="m241 248 104-78 70 91-86 95Z"/><path d="m145 332 96-84 88 108-93 55Z"/><path d="m329 356 86-95 76 37-25 123Z"/></g>
            </g>
            <text x="44" y="506" fontFamily="ui-monospace, monospace" fontSize="14" fill="#f4f0e7">APERIODIC / 001</text>
          </svg>
          <div className="art-caption"><span>01</span><p>A fixed vector mosaic.<br/>Zoom reveals the tile grammar.</p></div>
        </section>
      </div>
      <footer className="landing-footer"><span>Images stay on this device.</span><span>Works offline after the first load.</span></footer>
    </main>
  );
}
