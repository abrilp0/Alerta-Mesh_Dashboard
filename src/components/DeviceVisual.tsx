import { Antenna, BatteryCharging, Radio, ShieldCheck } from 'lucide-react'
import type { Beacon } from '../data'

type Props = {
  beacon: Beacon
  compact?: boolean
}

export default function DeviceVisual({ beacon, compact = false }: Props) {
  return (
    <div className={`device-stage tone-${beacon.tone} ${compact ? 'is-compact' : ''}`} aria-hidden="true">
      <div className="device-orbit orbit-one" />
      <div className="device-orbit orbit-two" />
      <div className="device-shadow" />
      <div className="device-unit">
        <div className="device-antenna"><span /></div>
        <div className="device-body">
          <div className="device-topline">
            <span className="device-brand">ALERTA MESH</span>
            <span className="device-led" />
          </div>
          <div className="device-screen">
            <div className="screen-row"><Radio size={compact ? 10 : 13} /><span>915 MHz</span></div>
            <strong>{beacon.short}</strong>
            <div className="screen-signal"><i /><i /><i /><i /></div>
          </div>
          <div className="device-ports"><span /><span /><span /></div>
          <div className="device-bottomline">
            <BatteryCharging size={compact ? 10 : 13} />
            <span>{beacon.battery}%</span>
            <ShieldCheck size={compact ? 10 : 13} />
          </div>
        </div>
        <div className="device-side" />
      </div>
      <div className="device-caption"><Antenna size={12} /><span>{beacon.hardware}</span></div>
    </div>
  )
}
