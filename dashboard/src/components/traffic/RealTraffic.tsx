import {useEffect,useRef,useState} from 'react'
import {connect,type MqttClient} from 'mqtt'
import Intersection from './Intersection'
import type {Direction,Signal} from '../../types/traffic'
type Mode='tradicional'|'adaptativo'
type RealLane={direction:Direction;signal:Signal;count:number;detected:boolean|null;distance:number|null;valid:boolean}
type Telemetry={device:string;source:string;mode:Mode;phase:number;uptime:number;rssi:number;remaining:number;greenNS:number;greenEO:number;lanes:RealLane[]}
const dirs=['Norte','Sur','Este','Oeste']
function parse(raw:string):Telemetry|null{
 try{const t=JSON.parse(raw) as Telemetry
 if(t.device!=='ST-01'||t.source!=='real'||!['tradicional','adaptativo'].includes(t.mode)||![t.phase,t.uptime,t.rssi,t.remaining,t.greenNS,t.greenEO].every(Number.isFinite)||!Array.isArray(t.lanes)||t.lanes.length!==4)return null
 if(!t.lanes.every((l,i)=>l.direction===dirs[i]&&['rojo','amarillo','verde'].includes(l.signal)&&Number.isFinite(l.count)&&typeof l.valid==='boolean'&&(l.valid?typeof l.detected==='boolean'&&typeof l.distance==='number'&&Number.isFinite(l.distance):l.detected===null&&l.distance===null)))return null
 return t
 }catch{return null}
}
export default function RealTraffic(){
 const [url,setUrl]=useState('ws://127.0.0.1:9001')
 const [endpoint,setEndpoint]=useState('')
 const [state,setState]=useState('Desconectado')
 const [connected,setConnected]=useState(false)
 const [data,setData]=useState<Telemetry|null>(null)
 const [fresh,setFresh]=useState(false)
 const [pending,setPending]=useState<Mode|null>(null)
 const [notice,setNotice]=useState('')
 const client=useRef<MqttClient|null>(null)
 const last=useRef(0)
 const requested=useRef(0)
 useEffect(()=>{
 if(!endpoint)return
 const c=connect(endpoint,{connectTimeout:5000,reconnectPeriod:2000,clean:true})
 client.current=c
 c.on('connect',()=>{setConnected(true);setState('Broker conectado; esperando telemetría');c.subscribe(['smarttraffic/telemetry','smarttraffic/status'])})
 c.on('message',(topic,payload)=>{
 if(topic==='smarttraffic/status'&&payload.toString()==='offline'){last.current=0;setFresh(false);setState('ESP32 desconectado');return}
 if(topic!=='smarttraffic/telemetry')return
 const t=parse(payload.toString());if(!t)return
 last.current=Date.now();setData(t);setFresh(true);setState('Telemetría en tiempo real')
 setPending(p=>p===t.mode?null:p)
 })
 c.on('close',()=>{setConnected(false);setFresh(false);setState('Broker desconectado; reconectando')})
 c.on('error',()=>setState('Error de conexión MQTT'))
 const timer=window.setInterval(()=>{if(Date.now()-last.current>5000)setFresh(false);if(Date.now()-requested.current>35000)setPending(null)},1000)
 return()=>{clearInterval(timer);c.end(true);client.current=null;last.current=0}
 },[endpoint])
 function start(){setData(null);setFresh(false);setConnected(false);setPending(null);setNotice('');setState('Conectando…');setEndpoint(url)}
 function stop(){setEndpoint('');setConnected(false);setFresh(false);setData(null);setPending(null);setState('Desconectado')}
 function mode(m:Mode){if(!client.current?.connected||!fresh)return;requested.current=Date.now();setPending(m);setNotice('Orden enviada; el ESP32 la aplica al iniciar el siguiente ciclo.');client.current.publish('smarttraffic/control/mode',m,{qos:1,retain:false},err=>{if(err){setPending(null);setNotice('No se pudo publicar la orden')}})}
 const live=connected&&fresh&&data!==null
 return <><section className="st-panel"><span className="st-eyebrow">LABORATORIO / MAQUETA REAL</span><h2>Smart Traffic en directo</h2><p>4 HC-SR04 → ESP32 → Mosquitto → Dashboard</p><div className="st-controls"><input aria-label="Dirección WebSocket MQTT" value={url} disabled={!!endpoint} onChange={e=>setUrl(e.target.value)} style={{padding:8,border:'1px solid #b9a99b',borderRadius:6,minWidth:230}}/><button className="st-button" disabled={!!endpoint||!/^wss?:\/\//.test(url)} onClick={start}>Conectar</button><button className="st-button" disabled={!endpoint} onClick={stop}>Desconectar</button></div><p role="status"><strong>{live?'● MAQUETA CONECTADA':state}</strong>{connected&&!fresh?' · Sin datos recientes':''}</p></section>
 {live&&data?<><div className="st-workspace"><section className="st-panel st-map-panel"><h2>Intersección 01 · datos reales</h2><Intersection lanes={data.lanes.map(l=>({...l,detected:l.valid&&l.detected===true}))} demand={data.lanes.map(l=>l.valid&&l.detected?1:0)} running={false} tick={0} remaining={data.remaining}/><p className="st-muted">Vehículos ilustrativos: uno por acceso ocupado; no representan trayectorias ni conteos reales de vehículos.</p></section><div className="st-stack"><section className="st-panel"><h2>Control de la maqueta</h2><p>Modo confirmado: <strong>{data.mode}</strong></p><div className="st-controls">{(['tradicional','adaptativo'] as Mode[]).map(m=><button key={m} className={'st-button '+(data.mode===m?'active':'')} disabled={pending!==null} onClick={()=>mode(m)}>{m}</button>)}</div><p role="status">{pending?'Pendiente: '+pending:notice}</p><p>Verde N–S: {data.greenNS} s · Verde E–O: {data.greenEO} s</p><div className="st-timer"><p className="st-muted">SIGUIENTE FASE</p><strong>{data.remaining} s</strong></div><p>RSSI: {data.rssi} dBm · Fase: {data.phase} · Operación: {data.uptime} s</p></section><section className="st-panel"><h2>Estado por vía</h2>{data.lanes.map(l=><div className="st-lane" key={l.direction}><div><strong>{l.direction}</strong><p>{!l.valid?'Sin eco / desconocido':l.detected?'Ocupado':'Libre'}</p><small>{l.distance===null?'—':l.distance.toFixed(1)+' cm'} · {l.count} detecciones</small></div><strong style={{color:{rojo:'#dc2626',amarillo:'#946800',verde:'#16805c'}[l.signal]}}>{l.signal}</strong></div>)}</section></div></div><section className="st-panel"><div className="flex items-center gap-4"><img width="95" src={import.meta.env.BASE_URL+'macotas/telequito/explicando.png'} alt="Telequito"/><div><h2>Telequito te explica</h2><p>{data.lanes.some(l=>!l.valid)?'Hay sensores sin eco. Una lectura desconocida no equivale a una vía libre.':data.mode==='adaptativo'?'El ESP32 compara la ocupación de ambos ejes al comenzar cada ciclo.':'En modo tradicional ambos ejes reciben diez segundos de verde.'}</p><p>Detecciones acumuladas: {data.lanes.reduce((s,l)=>s+l.count,0)}. No equivalen necesariamente a vehículos únicos.</p></div></div></section></>:<section className="st-panel"><h2>Esperando datos reales</h2><p>No se muestran estados simulados ni datos antiguos como si fueran actuales. Verifica Mosquitto, el ESP32 y el puerto 9001.</p></section>}</>
}
