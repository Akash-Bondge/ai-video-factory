export function ComingSoon({ title, checkpoint, items }: { title: string; checkpoint: string; items: string[] }) {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-white p-6">
        <p className="text-sm font-medium">Coming in checkpoint {checkpoint}</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-600">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
