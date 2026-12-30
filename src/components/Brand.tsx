import Image from 'next/image';

type Props = {
  href: string;
  english?: boolean;
  layout?: 'header' | 'footer' | 'staff';
};

// The supplied artwork has a 1536 × 1024 canvas. Frame the lettering in CSS
// so the site, print edition and staff pages all use the same source file.
export function FurnaMark({inverse=false,alt=''}:{inverse?:boolean;alt?:string}) {
  return <span className={inverse?'furna-mark inverse':'furna-mark'}>
    <Image src="/Restaurante-Rex/images/furna-bordo.png" width={1536} height={1024} alt={alt} loading="eager"/>
  </span>;
}

export default function Brand({ href, layout = 'header', english = false }: Props) {
  return <a className={layout === 'staff' ? 'staff-brand' : 'word-logo'} href={href}
    aria-label={english ? 'Furna — Home' : 'Furna — Início'}>
    <FurnaMark inverse={layout!=='header'}/>
  </a>;
}
