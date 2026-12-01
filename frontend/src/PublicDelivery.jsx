import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Clock3, Route as RouteIcon } from 'lucide-react';
import { CircleMarker, Polyline, MapContainer, TileLayer, useMap } from 'react-leaflet';
import { clockLabel, deliveryRequest, events } from './Deliveries.jsx';
import './tracking.css';

const localTime = new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' });
const localDate = new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', day: 'numeric', month: 'long', year: 'numeric' });

function Center({ position }) {
  const map = useMap();
  useEffect(() => { map.panTo([position.latitude, position.longitude]); }, [map, position.latitude, position.longitude]);
  return null;
}

function DriverPage({ token, route }) {
  const [active, setActive] = useState(false), [done, setDone] = useState(Boolean(route.events.delivered));
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const cancel = useRef(null);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    cancel.current = controller;
    let reading = false;
    function locate() {
      if (controller.signal.aborted || reading) return;
      reading = true;
      navigator.geolocation.getCurrentPosition(async ({ coords, timestamp }) => {
        if (controller.signal.aborted) return;
        try {
          await deliveryRequest('/position', { method: 'POST', token, signal: controller.signal,
            data: { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, captured: timestamp / 1000 } });
          setMessage('Position transmise à ' + clockLabel(Date.now() / 1000) + '.');
        } catch (error) {
          if (!controller.signal.aborted) {
            setMessage(error.message);
            if ([404, 409, 410].includes(error.status)) setActive(false);
          }
        } finally { reading = false; }
      }, error => {
        if (controller.signal.aborted) return;
        reading = false;
        setMessage(error.code === 1 ? 'Autorisez la localisation dans votre navigateur pour démarrer.' : 'Signal GPS indisponible. Nouvelle tentative en cours.');
        if (error.code === 1) setActive(false);
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
    }
    locate();
    const timer = setInterval(locate, 5000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [active, token]);

  async function action(name) {
    setMessage('');
    if (name === 'start' && (!window.isSecureContext || !navigator.geolocation)) {
      setMessage('Ouvrez le lien en HTTPS dans un navigateur compatible avec la localisation.'); return;
    }
    if (name !== 'start') { cancel.current?.abort(); setActive(false); }
    setBusy(true);
    try {
      await deliveryRequest('/driver/' + name, { method: 'POST', token });
      if (name === 'start') setActive(true);
      if (name === 'pause') setMessage('Partage arrêté.');
      if (name === 'deliver') setDone(true);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <section className="card tracking-card"><h2>{done ? 'Livraison terminée' : active ? 'Partage en cours' : 'Espace livreur'}</h2>
    {!done && <><p>Votre position est partagée uniquement pendant cette livraison.</p>
      <button className="primary-button" disabled={busy} onClick={() => action(active ? 'pause' : 'start')}>
        {active ? 'Arrêter le partage' : 'Démarrer la livraison'}</button>
      <button disabled={busy} onClick={() => action('deliver')}>J’ai livré</button></>}
    {message && <p role="status">{message}</p>}
  </section>;
}

export default function PublicDelivery({ role, token, deliveryId }) {
  const driver = role === 'livreur';
  const [route, setRoute] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    let timer;
    async function load() {
      try {
        const data = await deliveryRequest(deliveryId ? '/mine/' + encodeURIComponent(deliveryId) : driver ? '/driver/connect' : '/viewer', {
          method: driver ? 'POST' : 'GET', token, signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        setRoute(data); setError('');
        if (data.events.cancelled || data.events.delivered) return;
      } catch (failure) {
        if (ctrl.signal.aborted) return;
        setError(failure.status === 404 ? 'Ce lien est indisponible ou a expiré.' : 'Connexion au suivi interrompue. Nouvelle tentative en cours.');
        if (failure.status === 404) { setRoute(null); return; }
      }
      timer = setTimeout(load, 5000);
    }
    load();
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [deliveryId, driver, token]);
  const point = route?.position;
  const path = route?.geometry?.coordinates?.map(([lon, lat]) => [lat, lon]);
  const diff = route ? Math.round((route.eta - route.planned) / 60) : 0;
  const title = driver ? 'Votre livraison' : 'Suivi de livraison';
  return <main className="tracking-landscape"><div className="public-delivery delivery-workspace">
    {deliveryId && <a className="tracking-back" href="#/suivi"><ArrowLeft size={16} aria-hidden="true" />Mes livraisons</a>}
    <header className="tracking-hero tracking-hero-compact">
      <div className="tracking-hero-copy">
        {route && <p className="tracking-section-label"><RouteIcon size={17} aria-hidden="true" />{title}</p>}
        <h1>{route ? <>{route.origin} <ArrowRight size="0.72em" aria-label="vers" /> {route.destination}</> : title}</h1>
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    {!route && !error && <p role="status">Connexion à la livraison…</p>}
    {route && (route.events.cancelled ? <h2 role="status">Livraison annulée</h2> : driver ? <DriverPage token={token} route={route} /> : <>
      <section className="card tracking-card"><h2>{route.events.delivered ? 'Livrée' : route.paused ? 'Partage en pause' : point ? 'Position du livreur' : 'En attente de la position du livreur'}</h2>
        {point && <p>{route.stale || Date.now()/1000-point.captured >= 30 ? 'Position ancienne' : 'Position récente'} · Dernière réception {clockLabel(route.updated)} · Précision ±{Math.round(point.accuracy)} m</p>}
          {(path?.length || point) ? <MapContainer bounds={path?.length ? path : undefined} center={point ? [point.latitude, point.longitude] : undefined} zoom={14} className="tracking-map" scrollWheelZoom={false}>
            <TileLayer referrerPolicy="strict-origin" url={import.meta.env.VITE_MAP_TILE_URL || 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'} attribution={import.meta.env.VITE_MAP_TILE_ATTRIBUTION || (import.meta.env.VITE_MAP_TILE_URL ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' : 'Tiles &copy; Esri &mdash; Sources: Esri, HERE, Garmin, USGS, NGA')} />
            {path?.length > 0 && <Polyline positions={path} />}
            {point && <><Center position={point} /><CircleMarker center={[point.latitude, point.longitude]} radius={9} pathOptions={{color:'var(--surface)',fillColor:'var(--route)',fillOpacity:1}} /></>}
          </MapContainer> : null}
      </section>
      <div className="delivery-columns"><section className="card tracking-card tracking-arrival"><h2><Clock3 size={16} aria-hidden="true" />{route.events.delivered ? 'Arrivée enregistrée' : route.eta_at ? 'Arrivée estimée' : 'Arrivée prévue au départ'}</h2>
        <time className="tracking-arrival-time" dateTime={new Date(route.eta * 1000).toISOString()}>{localTime.format(route.eta * 1000)}<span>{localDate.format(route.eta * 1000)}</span></time><p>{diff > 0 ? diff + ' min de retard' : diff < 0 ? -diff + ' min d’avance' : 'Dans les temps'}{diff !== 0 && <> · Prévision initiale {clockLabel(route.planned)}</>}</p>
        {route.eta_at && <small>Dernier calcul · {clockLabel(route.eta_at)}</small>}</section>
      <section className="card tracking-card"><h2>Étapes de livraison</h2><ol className="delivery-events">
        {Object.entries(events).map(([id, name]) => <li key={id} className={route.events[id] ? 'step-reached' : undefined}><strong>{name}</strong><span>{route.events[id] ? clockLabel(route.events[id]) : 'En attente'}</span></li>)}
      </ol></section></div>
    </>)}
  </div></main>;
}
