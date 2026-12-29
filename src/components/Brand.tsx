import Image from 'next/image';

type Props = {
  href: string;
  english?: boolean;
  layout?: 'header' | 'footer' | 'staff';
};

export default function Brand({ href, layout = 'header', english = false }: Props) {
  const stacked = layout === 'footer';
  return <a className={layout === 'staff' ? 'staff-brand' : 'word-logo'} href={href}
    aria-label={english ? 'Furna — Home' : 'Furna — Início'}>
    <Image src={stacked ? '/Restaurante-Rex/images/furna-logo-claro.png' : '/Restaurante-Rex/images/furna-logo-header.png'}
      alt="" width={stacked ? 803 : 594} height={stacked ? 661 : 149}
      loading={stacked ? 'lazy' : 'eager'}/>
  </a>;
}
