import { restaurant } from '@/data/restaurant';
import { Icon } from './Icons';

const number = restaurant.phone || '925 204 024';
const href = 'tel:+351' + number.replace(/\s/g, '');
const tariff = 'Chamada para rede móvel nacional';

export default function Telephone({variant = 'inline', english = false}: {variant?: 'inline' | 'header' | 'visit' | 'footer'; english?: boolean}) {
  if (variant === 'inline') {
    return <><a className="phone-number" href={href}>{english && '+351 '}{number}</a>{' '}
      <span className="phone-cost">({english ? 'Call to a Portuguese mobile number' : tariff})</span></>;
  }
  return <a href={href} className={'phone-link phone-' + variant}>
    {variant !== 'footer' && <Icon name="phone" size={variant === 'header' ? 21 : 28}/>}
    <span>
      <span className="phone-number">+351 {number}</span>
      <span className="phone-cost">{tariff}</span>
    </span>
  </a>;
}
