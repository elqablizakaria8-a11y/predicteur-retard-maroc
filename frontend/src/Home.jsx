import { ArrowRight, ArrowUpRight, ChartNoAxesColumnIncreasing, ChevronDown, Clock3, CloudSun, LocateFixed, MapPin, Route, Truck } from 'lucide-react';
import './home.css';

const destinations = [
  { page: 'plan', icon: Route, label: 'Planifier un trajet', description: 'Choisissez vos villes et votre heure de départ. Comparez la durée prévue au temps de référence.' },
  { page: 'simulation', icon: Truck, label: 'Simulation', description: 'Parcourez votre itinéraire à votre rythme avec les commandes de lecture.' },
  { page: 'tracking', icon: LocateFixed, label: 'Suivi GPS', description: 'Retrouvez vos livraisons et la dernière position partagée par le livreur.' },
];

export default function Home({ navigate }) {
  return <main className="wasel-home">
    <header className="home-cover">
      <div className="home-cover-copy">
        <p className="home-location"><MapPin size={15} aria-hidden="true" />Trajets au Maroc</p>
        <h1>Votre carnet<br />de route.</h1>
        <p className="home-intro">Préparez votre itinéraire, estimez votre heure d’arrivée et suivez vos livraisons avec Wasel.</p>
        <button className="home-start" onClick={() => navigate('plan')}>Planifier un trajet <ArrowRight size={18} aria-hidden="true" /></button>
      </div>
      <div className="home-cover-image" role="img" aria-label="Une route sinueuse vue du ciel traverse une forêt dense." />
    </header>
    <nav className="home-destinations" aria-label="Outils Wasel">
      {destinations.map(({ page, icon: Icon, label, description }) => <button className={'home-tool home-tool-' + page} key={page} onClick={() => navigate(page)}>
        <span className="home-tool-icons"><span className="home-tool-mark"><Icon size={22} aria-hidden="true" /></span><ArrowUpRight size={19} aria-hidden="true" /></span>
        <strong>{label}</strong><span>{description}</span>
      </button>)}
    </nav>
    <div className="home-insights">
      <section className="journey-ticket" aria-labelledby="example-title">
        <header><div><p className="home-trip-label">Exemple de trajet</p><h2 id="example-title">Casablanca <span>→</span> Rabat</h2></div>
          <span className="ticket-duration"><Clock3 size={16} aria-hidden="true" />1 h 10 estimée</span></header>
        <div className="ticket-times"><div><small>Départ</small><strong>15:00</strong></div>
          <div className="ticket-track" aria-hidden="true"><i/><Route size={22}/><i/></div>
          <div><small>Arrivée prévue</small><strong>16:10</strong></div></div>
        <footer><span>Temps de référence <b>1 h 08</b></span><span>Écart estimé <b>+2 min</b></span></footer>
      </section>
      <section className="home-history-card"><ChartNoAxesColumnIncreasing aria-hidden="true" size={25}/>
        <h2>Votre historique</h2><p>Consultez vos livraisons passées et l’activité de votre compte par période.</p>
        <button onClick={() => navigate('history')}>Voir mes statistiques <ArrowUpRight size={16} aria-hidden="true"/></button>
      </section>
    </div>
    <details className="home-guide">
      <summary>Comment Wasel estime votre trajet <ChevronDown size={18} aria-hidden="true" /></summary>
      <div className="estimate-guide">
        <div><Route size={18} aria-hidden="true"/><h3>Itinéraire</h3><p>OSRM calcule la route entre vos deux adresses et sa durée de référence à partir des données OpenStreetMap.</p></div>
        <div><CloudSun size={18} aria-hidden="true"/><h3>Heure et météo</h3><p>Le modèle tient compte de l’heure locale et des prévisions Open-Meteo pour estimer la durée du trajet.</p></div>
        <div><Clock3 size={18} aria-hidden="true"/><h3>Heure d’arrivée</h3><p>Wasel ajoute la durée estimée à l’heure de départ. Ici, un départ à 15 h 00 mène à une arrivée prévue à 16 h 10.</p></div>
      </div>
    </details>
    <footer className="home-footer">
      <p>Wasel · Prototype éducatif fondé sur des trajets simulés.</p>
      <div><a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a><a href="https://project-osrm.org/">OSRM</a><a href="https://open-meteo.com/">Open-Meteo</a></div>
    </footer>
  </main>;
}
