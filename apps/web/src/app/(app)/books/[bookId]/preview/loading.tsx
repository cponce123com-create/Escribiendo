export default function LoadingPreview() {
  return (
    <div role="status" className="mx-auto max-w-3xl text-center py-8">
      <p className="font-serif text-2xl">Preparando la vista previa…</p>
      <div
        aria-hidden="true"
        className="panel mx-auto mt-6 aspect-[5/8] max-w-sm p-12 motion-safe:animate-pulse"
      >
        <div className="mx-auto mb-10 h-4 w-1/2 rounded bg-accent/20" />
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className="mb-3 h-2 rounded bg-accent/10" />
        ))}
      </div>
    </div>
  );
}
