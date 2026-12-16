import { ArrowUpRight, BatteryMedium, MapPin, MessageSquare, RadioTower } from 'lucide-react'
import type { Beacon } from '../data'
import DeviceVisual from './DeviceVisual'

type Props = {
  beacon: Beacon
  view: 'grid' | 'list'
  onOpen: (beacon: Beacon) => void
  onMessage: (beacon: Beacon) => void
}

export default function BeaconCard({ beacon, view, onOpen, onMessage }: Props) {
  if (view === 'list') {
    return (
      <article className="beacon-row">
        <button className="row-identity" onClick={() => onOpen(beacon)} aria-label={`Abrir ficha de ${beacon.name}`}>
          <span className={`row-node tone-text-${beacon.tone}`}>{beacon.short}</span>
          <span><strong>{beacon.name}</strong><small>{beacon.kind} · {beacon.serial}</small></span>
        </button>
        <span className="row-location"><MapPin size={14} />{beacon.location}</span>
        <span className="row-metric"><BatteryMedium size={15} />{beacon.battery}% · {beacon.voltage}</span>
        <span className="row-metric"><RadioTower size={15} />{beacon.snr}</span>
        <span className="status-badge"><i />En línea</span>
        <div className="row-actions">
          <button className="icon-button" onClick={() => onMessage(beacon)} aria-label={`Enviar mensaje a ${beacon.name}`}><MessageSquare size={17} /></button>
          <button className="icon-button" onClick={() => onOpen(beacon)} aria-label={`Ver ${beacon.name}`}><ArrowUpRight size={17} /></button>
        </div>
      </article>
    )
  }

  return (
    <article className="beacon-card">
      <div className="beacon-visual">
        <DeviceVisual beacon={beacon} />
        <div className="visual-badges">
          <span className="status-badge"><i />En línea</span>
          <span className="hardware-badge">{beacon.short}</span>
        </div>
        <button className="visual-open" onClick={() => onOpen(beacon)}>Explorar unidad <ArrowUpRight size={15} /></button>
      </div>
      <div className="beacon-copy">
        <div className="beacon-title-row">
          <div><p>{beacon.kind}</p><h3>{beacon.name}</h3></div>
          <span className="serial">#{beacon.serial}</span>
        </div>
        <p className="beacon-location"><MapPin size={14} />{beacon.location}</p>
        <div className="beacon-specs">
          <div><span>Batería</span><strong>{beacon.battery}<small>%</small></strong><em>{beacon.voltage}</em></div>
          <div><span>Enlace</span><strong>{beacon.snr}</strong><em>SNR</em></div>
          <div><span>Último pulso</span><strong className="seen-value">{beacon.lastSeen.replace('hace ', '')}</strong><em>actualizado</em></div>
        </div>
        <div className="battery-track" aria-label={`Batería ${beacon.battery} por ciento`}><span style={{ width: `${beacon.battery}%` }} /></div>
        <div className="beacon-footer">
          <button className="text-action" onClick={() => onOpen(beacon)}>Ficha técnica <ArrowUpRight size={15} /></button>
          <button className="message-action" onClick={() => onMessage(beacon)} aria-label={`Mensajear ${beacon.name}`}><MessageSquare size={16} />Mensaje</button>
        </div>
      </div>
    </article>
  )
}
