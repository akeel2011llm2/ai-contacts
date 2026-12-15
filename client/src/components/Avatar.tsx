import { initials } from '../lib/ui';

interface Props {
  name: string | null;
  photo: string | null;
  size?: number;
  active?: boolean;
}

const TONES = ['avatar--accent', 'avatar--violet', 'avatar--sky'];

function toneFor(name: string | null): string {
  const s = name ?? '';
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

export function Avatar({ name, photo, size = 36, active = false }: Props) {
  const style = { width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.33)) };
  if (photo) {
    return <span className="avatar" style={style}><img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" /></span>;
  }
  return (
    <span className={`avatar ${active ? 'avatar--accent' : toneFor(name)}`} style={style} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
