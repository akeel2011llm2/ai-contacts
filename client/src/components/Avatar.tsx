interface Props {
  name: string | null;
  photo: string | null;
  size?: number;
  active?: boolean;
}

export function Avatar({ name, photo, size = 36, active = false }: Props) {
  const initials = (name ?? '?')
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  if (photo) {
    return (
      <img
        src={photo}
        alt=""
        style={{ width: size, height: size }}
        className={`shrink-0 rounded-full object-cover ring-2 ${active ? 'ring-indigo-300' : 'ring-transparent'}`}
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
        active ? 'bg-indigo-600 text-white' : 'bg-stone-200 text-stone-600'
      }`}
    >
      {initials}
    </div>
  );
}
