import Menu from '@/components/Menu';
import { Hero, Gallery } from '@/components/Showcase';
import VisitorPage from '@/components/VisitorPage';
import { VisitStrip, RestaurantIntro } from '@/components/Visit';

export default function Home() {
  return <VisitorPage page="home">
    <Hero/>
    <VisitStrip/>
    <Menu/>
    <RestaurantIntro/>
    <Gallery/>
  </VisitorPage>;
}
