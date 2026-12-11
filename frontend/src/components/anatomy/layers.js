// Original educational shapes, not a medical scan or validated anatomical atlas.
export const SYSTEMS = [
 {id:'organs',label:'Internal organs',color:'#5dd8e8',detail:'Explore seven major organ groups.'},
 {id:'skeletal',label:'Skeletal',color:'#e7ddc5',detail:'Bones support the body and protect internal structures.'},
 {id:'muscular',label:'Muscular',color:'#ed9188',detail:'Skeletal muscles contract to move the joints and maintain posture.'},
 {id:'nervous',label:'Nervous',color:'#d4b9ff',detail:'The brain, spinal cord and peripheral nerves carry signals throughout the body.'},
 {id:'circulatory',label:'Circulatory',color:'#ff8f9b',detail:'The heart moves blood through arteries and veins.'},
 {id:'digestive',label:'Digestive',color:'#f4bf91',detail:'The digestive tract processes food and absorbs nutrients.'},
];
const sides=[-1,1];
const mirror=(path,s)=>path.map(([x,y,z])=>[s*x,y,z]);
const line=(points,color,width)=>({points,color,width});
export const BONES=[
 [[0,2.47,0,.34,.42,.29], [0,2.13,.1,.25,.13,.21], [0,1.55,.28,.06,.34,.055], [0,.04,-.03,.48,.22,.25]],
 Array.from({length:18},(_,i)=>[0,1.95-i*.105,-.20,.095,.051,.085]),
 ...sides.map(s=>[[s*.69,1.50,0,.12,.13,.12],[s*.80,.99,0,.075,.37,.075],[s*.86,.28,.045,.043,.38,.046],[s*.98,.28,-.045,.046,.38,.046],[s*.98,-.23,0,.085,.17,.07],[s*.26,-.59,0,.095,.56,.10],[s*.27,-1.17,.07,.12,.12,.09],[s*.22,-1.62,0,.076,.45,.08],[s*.34,-1.62,0,.047,.43,.047],[s*.28,-2.21,.10,.12,.10,.27]])
].flat();
export const RIBS=sides.flatMap(s=>Array.from({length:9},(_,i)=>line(Array.from({length:19},(_,j)=>{const a=j*Math.PI/18,r=.32+.17*Math.sin((i+1)*Math.PI/11);return [s*Math.sin(a)*r,1.72-i*.092-.12*Math.sin(a),-.20*Math.cos(a)+.065];}),'#eee3cc',.037)));
export const MUSCLES=[
 ...sides.flatMap(s=>[[s*.24,1.64,.23,.25,.18,.115],[s*.60,1.50,.04,.17,.22,.19],[s*.79,1.10,.09,.12,.30,.12],[s*.80,1.04,-.11,.13,.30,.10],[s*.92,.31,.05,.10,.32,.11],[s*.34,.86,.14,.12,.35,.10],[s*.18,.82,.25,.15,.16,.08],[s*.17,.50,.24,.14,.15,.08],[s*.15,.20,.22,.13,.15,.08],[s*.30,-.49,.11,.18,.48,.15],[s*.25,-.58,-.13,.18,.47,.14],[s*.28,-1.57,-.08,.14,.39,.14]])
];
export const NERVES=[line([[0,2.40,-.08],[0,2.05,-.12],[0,1.45,-.20],[0,.85,-.22],[0,.1,-.20]],'#e5c6ff',.045),...sides.flatMap(s=>[
 line(mirror([[0,1.86,-.15],[.50,1.6,-.06],[.75,1.2,.03],[.86,.66,.025],[.93,.22,.035],[.98,-.26,.05]],s),'#d8b5ff',.026),
 line(mirror([[0,.30,-.20],[.23,.04,-.03],[.27,-.59,.02],[.29,-1.15,.04],[.27,-1.75,.04],[.28,-2.23,.15]],s),'#d8b5ff',.029),
 ...Array.from({length:6},(_,i)=>line(mirror([[0,1.61-i*.18,-.20],[.23,1.55-i*.18,-.10],[.41,1.45-i*.18,.08]],s),'#bda5eb',.018)),
 ...Array.from({length:4},(_,i)=>line(mirror([[.98,-.18,.03],[.88+i*.064,-.39,.05]],s),'#d8b5ff',.012))
])];
export const VESSELS=[line([[.06,1.25,.3],[.02,1.66,.13],[0,1.97,.06],[0,2.34,.07]],'#ff8191',.048),line([[.06,1.22,.28],[.04,.8,.08],[.03,.14,.04]],'#ff8191',.05),...sides.flatMap(s=>[
 line(mirror([[.03,1.58,.1],[.60,1.56,.05],[.77,1.08,.05],[.89,.42,.07],[.98,-.25,.04]],s),'#ff8191',.027),
 line(mirror([[.03,.12,.04],[.25,-.32,.04],[.27,-1.10,.04],[.28,-1.75,.04],[.29,-2.2,.13]],s),'#ff8191',.032),
 line(mirror([[.08,1.43,-.06],[.56,1.5,-.13],[.72,1.08,-.1],[.84,.42,-.1],[.95,-.23,-.04]],s),'#66bdf3',.028),
 line(mirror([[.09,1.25,-.05],[.10,.55,-.1],[.09,.12,-.13],[.21,-.55,-.08],[.22,-1.22,-.08],[.24,-2.18,-.02]],s),'#66bdf3',.032)
])];
export const DIGESTION=[line([[0,2.11,.02],[0,1.62,.03],[0,1.05,.03],[.16,.79,.16],[.25,.6,.20]],'#f5bf91',.061),line([[.28,.36,.18],[.38,.2,.15],[.36,-.10,.17],[-.35,-.10,.17],[-.36,.29,.15],[.22,.29,.16]],'#edac82',.07)];
export function motionPoint(points, fraction) {
 const n=Math.max(0,Math.min(.999999,fraction))*(points.length-1), i=Math.floor(n), f=n-i;
 return points[i].map((v,k)=>v+(points[i+1][k]-v)*f);
}
