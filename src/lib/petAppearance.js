// 展示与记忆参考图共用穿戴几何，避免帽子、围巾各画一套而错位。
import { PET_COSTUME_ANCHORS } from './petCostumeAnchors.js';
export const PET_RED = '#bc4842', PET_TRIM = '#fff7e7', PET_SCARF_LIGHT = '#df8a74';
export const PET_HAT_PATHS = [
 { fill:PET_RED, d:'M6 1h8v2h4v3h3v6H3V7h3z' },
 { fill:PET_TRIM, d:'M2 11h20v4H2zM3 4h4v4H3z' },
];
export function petCostumeGeometry(kind, state='idle', frame=0, scale=1) {
 const list=PET_COSTUME_ANCHORS[kind]?.[state] || PET_COSTUME_ANCHORS[kind]?.idle;
 const [x,y,neck]=list?.[frame%list.length] || [21,5,13];
 return {hat:{x:(x-6)*scale,y:(y-6.5)*scale,w:12*scale,h:8*scale},scarf:{x:(x-(kind==='crab'?5.5:6.5))*scale,y:neck*scale,w:(kind==='crab'?11:13)*scale,h:2*scale,tailW:2.5*scale,tailH:4*scale}};
}
export function petCostumeStyle(kind,state,frame,scale) {
 const {hat:h,scarf:s}=petCostumeGeometry(kind,state,frame,scale);
 return {'--hat-x':h.x+'px','--hat-y':h.y+'px','--hat-w':h.w+'px','--hat-h':h.h+'px','--scarf-x':s.x+'px','--scarf-y':s.y+'px','--scarf-w':s.w+'px','--scarf-h':s.h+'px','--tail-w':s.tailW+'px','--tail-h':s.tailH+'px','--outfit-red':PET_RED,'--outfit-light':PET_SCARF_LIGHT};
}
