import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, CheckCheck, Layers3, PackageX } from 'lucide-react';
import { clockLabel, deliveryRequest, deliveryStatus } from './Deliveries.jsx';
import './history.css';

const DAY = 86400000;
const zone = 'Africa/Casablanca';
const dates = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const displayDay = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const fullDay = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', dateStyle: 'long' });
const periods = [[7, '7 jours'], [30, '30 jours'], [90, '90 jours'], [0, 'Tout']];

// Map Moroccan calendar dates to integer days. A clock change cannot shift a bin.
function calendarDay(ms) {
  const parts = Object.fromEntries(dates.formatToParts(ms).map(({ type, value }) => [type, value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / DAY;
}

function activity(rows, days) {
  const today = calendarDay(Date.now());
  const firstDay = days ? today - days + 1 : Math.min(today, calendarDay((rows.at(-1)?.events.created ?? Date.now() / 1000) * 1000));
  const span = today - firstDay + 1;
  const binDays = span <= 7 ? 1 : span <= 35 ? 7 : span <= 98 ? 14 : Math.ceil(span / 8);
  const bins = Array.from({ length: Math.ceil(span / binDays) }, (_, i) => ({
    start: firstDay + i * binDays, end: Math.min(today, firstDay + (i + 1) * binDays - 1), count: 0,
  }));
  const visible = rows.filter(row => {
    const day = calendarDay(row.events.created * 1000);
    if (day < firstDay || day > today) return false;
    bins[Math.floor((day - firstDay) / binDays)].count++;
    return true;
  });
  return { bins, visible, binDays };
}

function ActivityChart({ bins, binDays }) {
  const max = Math.max(1, ...bins.map(bin => bin.count));
  return <section className="history-chart" aria-labelledby="history-activity">
    <header><h2 id="history-activity">Activité des livraisons</h2><span>{binDays === 1 ? 'Créations par jour' : 'Créations par période de ' + binDays + ' jours'}</span></header>
    <ol className="history-bars">
      {bins.map(({ start, end, count }) => {
        const range = start === end ? fullDay.format(start * DAY) : fullDay.format(start * DAY) + ' – ' + fullDay.format(end * DAY);
        return <li key={start} aria-label={range + ' : ' + count + ' livraisons'} title={range + ' · ' + count}>
          <span className="history-bar-area"><span className="history-bar" style={{height: (count / max * 75) + '%'}}><b>{count}</b></span></span>
          <span className="history-tick">{displayDay.format(start * DAY)}</span>
        </li>;
      })}
    </ol>
  </section>;
}

export default function DeliveryHistory({ onExpired }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active;
    async function load() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      setRows(null); setError('');
      try {
        const data = await deliveryRequest('', { signal: controller.signal });
        if (!controller.signal.aborted) setRows(data.deliveries.slice().sort((a,b) => b.events.created - a.events.created));
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onExpired();
        else setError(failure.message);
      }
    }
    load();
    window.addEventListener('focus', load);
    return () => { active?.abort(); window.removeEventListener('focus', load); };
  }, [attempt, onExpired]);

  const { bins, visible, binDays } = activity(rows || [], days);
  const delivered = visible.filter(row => row.events.delivered != null).length;
  const cancelled = visible.filter(row => row.events.cancelled != null).length;
  return <div className="history-desk">
    <header className="history-heading"><div><p className="history-overline">Espace personnel</p><h1>Historique des livraisons</h1>
      <p>Retrouvez vos trajets et leur évolution sur la période choisie.</p></div>
      <div className="history-period" role="group" aria-label="Période de création">
        {periods.map(([value, label]) => <button key={value} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
      </div>
    </header>
    {error ? <div className="history-message" role="alert">{error} <button onClick={() => setAttempt(n => n + 1)}>Réessayer</button></div> :
      !rows ? <p role="status">Chargement de votre historique…</p> : <>
        <div className="history-overview">
          <section className="history-totals" aria-label="Statistiques de la période">
            <div className="history-total-main"><Layers3 size={20} aria-hidden="true"/><span>Livraisons créées</span><strong>{visible.length}</strong></div>
            <div><CheckCheck size={17} aria-hidden="true"/><span>Livrées</span><strong>{delivered}</strong></div>
            <div><PackageX size={17} aria-hidden="true"/><span>Annulées</span><strong>{cancelled}</strong></div>
          </section>
          <ActivityChart bins={bins} binDays={binDays} />
        </div>
        <section className="history-register"><header><h2>Journal des livraisons</h2><span><CalendarDays size={15} aria-hidden="true"/>Heure du Maroc</span></header>
          {visible.length ? <ul>{visible.map(item => {
            const status = deliveryStatus(item);
            return <li key={item.id}><div><strong>{item.origin} → {item.destination}</strong><time dateTime={new Date(item.events.created * 1000).toISOString()}>Créée le {clockLabel(item.events.created)}</time></div>
              <span className={'desk-status desk-status-' + status.tone}>{status.label}</span>
              {!item.expired && <a href={'#/suivi?livraison=' + encodeURIComponent(item.id)} aria-label={'Ouvrir le suivi de ' + item.origin + ' vers ' + item.destination}>Suivi <ArrowUpRight size={15} aria-hidden="true"/></a>}
            </li>;
          })}</ul> : <div className="history-empty"><strong>{rows.length ? 'Aucune livraison créée sur cette période.' : 'Votre historique commence ici.'}</strong>
            {rows.length ? <button onClick={() => setDays(0)}>Afficher toutes les dates</button> : <a href="#/suivi">Accéder à Mes livraisons →</a>}
          </div>}
        </section>
      </>}
  </div>;
}
