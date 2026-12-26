import { restaurant } from '@/data/restaurant';
import { Icon } from './Icons';

const number = restaurant.phone || '925 204 024';
const href = 'tel:+351' + number.replace(/\s/g, '');
const tariff = 'Chamada para rede móvel nacional';

export default function Telephone({variant = 'inline'}: {variant?: 'inline' | 'header' | 'visit' | 'footer'}) {
  if (variant === 'inline') {
    return <><a className="phone-number" href={href}>{number}</a> <span className="phone-cost">({tariff})</span></>;
  }
  return <a href={href} className={'phone-link phone-' + variant}>
    {variant !== 'footer' && <Icon name="phone" size={variant === 'header' ? 21 : 28}/>}
    <span>
      <span className="phone-number">+351 {number}</span>
      <span className="phone-cost">{tariff}</span>
    </span>
  </a>;
}
