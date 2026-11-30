import { MapPin, Route, Play } from 'lucide-react';

export default function PageBanner({ simulation }) {
  const Symbol = simulation ? Play : Route;
  return <header className="route-cover">
    <div className="route-cover-copy">
      <div className="route-locator"><MapPin size={15} aria-hidden="true" />Maroc</div>
      <h1>{simulation ? 'Simulation de livraison' : 'Planifier un trajet'}</h1>
      <p>{simulation
        ? 'Rejouez le parcours, ajustez la vitesse et suivez la progression du véhicule.'
        : 'Choisissez votre itinéraire et votre heure de départ pour estimer la durée du voyage.'}</p>
    </div>
    <div className="route-cover-photo" aria-hidden="true">
      <span className="route-seal"><Symbol size={23} strokeWidth={1.6} /></span>
    </div>
  </header>;
}
