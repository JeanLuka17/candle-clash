import type { Vector3 } from "three";
import { block, colors, drop, type energy, gem, stone, voidCore } from "./spectacle";

const { sin, cos, PI, max, min } = Math;
const tau = PI*2, white = 0xfff8de, sides = [-1,1];
const dark = 0x130f2c, gold = 0xffda3c;

// Attack space: +X always points at the opponent, +Z towards the audience.
// The same silhouettes grow around a glove/boot or detach and fly through
// the lane. All parts, including the summons' faces, use the shared batches.
export function powers(fx: ReturnType<typeof energy>, lite: boolean) {
  const {stroke, body, at} = fx;
  const arc = lite ? 9 : 15, circle = lite ? 20 : 32;

  function ring(color: number, alpha: number, x: number, y: number, z: number,
    rx: number, ry: number, rz: number, w: number, count = circle, spin = 0) {
    stroke(color,alpha,count,s => {
      const u = tau*s+spin;
      return at(x+rx*cos(u),y+ry*sin(u),z+rz*cos(u),w);
    });
  }

  function summon(id: number, center: Vector3, t: number, scale: number, alpha: number, ranged: boolean) {
    if (scale < .02 || alpha < .01) return;
    const {x,y,z} = center, [a,b] = colors[id], k = scale;
    const time = t*19;
    // Coordinates below are relative to one travelling core; its satellites
    // and wakes collapse together rather than blinking off on the hit frame.
    function part(form: number, color: number, dx: number, dy: number, dz: number,
      w: number, h = w, d = w, roll = 0, yaw = 0) {
      body(form,color,alpha,x+dx*k,y+dy*k,z+dz*k,w*k,h*k,d*k,roll,yaw);
    }
    function pos(dx: number, dy: number, dz: number, w: number) {
      return at(x+k*dx,y+k*dy,z+k*dz,k*w);
    }
    switch (id) {
      case 0: { // Helion: a solar kestrel. The two wings bank out of phase.
        for (const side of sides) {
          const count = lite ? 4 : 6;
          for (let j=0; j<count; j++) {
            const f = j/(count-1), sweep = sin(time+side*.54);
            const dx = -.57-.63*f+.18*sweep;
            const dy = (.89-f*.76+.24*sweep)*(side > 0 ? 1 : .73);
            const dz = side*.52-.42;
            stroke(j%2 ? a : b,alpha*.92,arc,s => pos(dx*s,side*(dy*s+.22*sin(PI*s)),
              dz*s+.18*sin(s*4+time)*s,(.09+.055*f)*sin(PI*s)));
            part(gem,j%2 ? 0xff4423 : gold,dx*.87,side*dy*.96,dz*.87,.21,.052,.05,
              -side*(.56-.45*f));
          }
        }
        part(drop,0xff3d0a,0,0,0,.32,.19,.18);
        part(gem,white,.22,.055,.02,.24,.08,.1,-.21);
        part(gem,b,-.09,.184,.07,.26,.072,.08,-.51);
        part(gem,gold,-.12,.093,.144,.26,.076,.08,-.18);
        part(gem,dark,.116,.072,.178,.094,.044,.03,.23);
        part(gem,white,.14,.072,.195,.036,.017,.015,.23);
        for (let i=-1; i<=1; i++) stroke(i ? a : b,alpha,arc,s =>
          pos(-s*1.55,(.19*i+.115*sin(s*7-time))*s,.18*s*i,.18*(1-s)));
        break;
      }
      case 1: { // Aurum: charging bull, with upturned horns and a nose ring.
        part(drop,0xab490a,-.046,-.016,0,.37,.343,.285);
        part(gem,a,.023,.11,.154,.272,.299,.145,.15);
        part(drop,0x783a30,.187,-.14,.211,.234,.156,.183,-.2);
        for (const side of sides) {
          const horn = (s: number) => .04+side*(.21+.37*sin(s*1.92));
          stroke(b,alpha,arc,s => pos(horn(s),.142+.56*s*s,.061+.12*s,.145*(1-s*s)));
          for (let j=0; j<4; j++) {
            const u = j*.19;
            part(gem,j%2 ? a : b,horn(u),.142+.56*u*u,.061+.12*u,.131,.121-.08*u,.122,side*u);
          }
          const dx = .094+side*.164;
          part(gem,dark,dx,.056,.282,.138,.056,.038,side*.39);
          part(gem,white,dx,.046,.315,.081,.023,.021,side*.39);
          part(voidCore,dark,.214+side*.096,-.122,.378,.044,.058,.026,-side*.49);
        }
        ring(gold,alpha,x+.235*k,y-.297*k,z+.32*k,.109*k,.126*k,.041*k,.06*k,12);
        for (let i=0; i<5; i++) {
          const u = i*1.26+time;
          part(block,i%2 ? b : a,-.39-i*.135,.23*cos(u),.26*sin(u),.23,.042,.056,.16*cos(u),.16*sin(u));
        }
        break;
      }
      case 2: { // Etherion: an articulated storm wyrm with a forked plasma tail.
        const n = lite ? 8 : 13;
        for (let i=n; i>0; i--) {
          const f = i/n, wave = f*7-time, r = .21*(1-.74*f);
          part(gem,i%3 ? b : a,-f*1.71,.38*sin(wave)*f,.42*cos(wave)*f,r*1.36,r,r,.52*cos(wave),wave);
          if (i%2) part(gem,a,-f*1.71-.065,.38*sin(wave)*f+r,.42*cos(wave)*f,r*.49,r*1.41,r,.67);
        }
        for (const s of sides) {
          stroke(s > 0 ? a : b,alpha,arc*2,(u,i) => pos(-u*1.91,
            u*(.38*sin(7*u-time)+s*.26)+sin(i*44)*.084, .38*u*cos(7*u-time)+.13, .086*(1-u*.7)));
          part(gem,b,-.21,.263,s*.167,.43,.091,.104,-.45);
        }
        part(gem,a,0,.054,0,.41,.25,.21);
        part(gem,0x331893,.11,.089,.174,.21,.075,.04,-.34);
        part(gem,white,.14,.068,.211,.09,.032,.024,-.34);
        part(gem,a,.17,-.15,0,.26,.067,.14,-.38);
        part(gem,white,.284,-.027,.11,.039,.103,.048,-.23);
        break;
      }
      case 3: { // Blitz: a cartoon ramjet, swept fins and twin cyan exhausts.
        for (const side of sides) {
          part(gem,0xff3436,-.25,side*.175,0,.22,.089,.095,-side*.64);
          stroke(b,alpha,arc,s => pos(-.3-s*1.42,side*(.12+.07*sin(time*2+s*7)*s),
            .11*sin(s*5+time),.12*(1-s)));
        }
        part(block,dark,-.32,0,0,.074,.17,.14);
        part(drop,a,-.01,0,0,.389,.206,.205);
        part(gem,0xff2630,.29,0,0,.27,.179,.178);
        part(voidCore,dark,.04,.025,.183,.131,.13,.052);
        part(drop,b,.04,.025,.227,.086,.083,.033);
        part(gem,white,.075,.062,.26,.035);
        ring(white,alpha,x-.177*k,y,z,.018*k,.195*k,.195*k,.048*k);
        stroke(a,alpha,arc,u => pos(-.35-u*1.13,.04*sin(time*3+u*9)*u,0,.156*(1-u)));
        break;
      }
      case 4: { // Virox: a volatile tadpole with a rippling trail of venom.
        for (let i=1; i<=9; i++) {
          const f = i/9, w = .19*(1-.76*f);
          part(drop,i%3 ? a : b,-f*1.31,.25*sin(time-f*6)*f,.22*cos(f*4+time)*f,w*1.24,w,w);
        }
        part(drop,0x56da17,0,0,0,.36,.28+.037*sin(time*2),.29);
        part(drop,a,.045,-.066,.136,.3,.169,.18);
        for (const side of sides) {
          const dx = .056+.164*side;
          part(drop,a,dx,.2,.078,.138,.16,.142);
          part(drop,0xff287b,dx,.207,.193,.096,.101,.059);
          part(voidCore,dark,dx+.022,.21,.239,.036,.073,.031);
          part(drop,white,dx+.037,.242,.263,.022);
        }
        part(voidCore,dark,.105,-.048,.303,.19,.069,.031,.086);
        part(drop,0xff527e,.104,-.079,.324,.11,.029,.019,.086);
        break;
      }
      case 5: { // NEXUS: a singularity held open by counter-rotating gates.
        part(voidCore,a,0,0,0,.31);
        ring(a,alpha,x,y,z,.32*k,.32*k,.024*k,.125*k);
        for (const side of sides) {
          stroke(side > 0 ? b : a,alpha,3,s => {
            const angle = tau*s+side*time*.67;
            return pos(.48*cos(angle),.48*sin(angle),.155*side,.068);
          });
          for (let i=0; i<6; i++) {
            const angle = i*PI/3+time;
            part(block,i%2 ? a : b,-.27-i*.17,.36*cos(angle)*side,.31*sin(angle)*side,.076,.036,.057,angle,time);
          }
        }
        stroke(a,alpha,arc,s => pos(-1.47*s,0,0,.16*(1-s)));
        break;
      }
      case 6: // Frostfang: closing ice jaws.
        for (const side of sides) for (let i=0; i<5; i++) {
          const h = .21-.026*i;
          part(gem,i%2 ? b : a,.24-i*.19,side*(.27-.02*i),.087*i,h*.56,h,.1,.28*side,time);
        }
        part(gem,white,0,0,0,.56,.094,.12);
        break;
      case 7: // Venom: barbed scorpion tail.
        for (let i=0; i<9; i++) {
          const u = i*.31;
          part(gem,i%2 ? a : b,-.38*sin(u)-.24*u,.32*(1-cos(u)),.11*sin(u),.14,.113,.126,u,time);
        }
        part(gem,white,.14,-.08,0,.32,.082,.11,-.39);
        break;
      case 8: // Raijin: three electric claws.
        for (let j=-1; j<=1; j++) {
          part(gem,a,.13,.18*j,0,.42,.057,.09,.22*j);
          stroke(j ? a : b,alpha,arc,(s,i) =>
            pos(-s*1.33,j*(.17+s*.25)+.109*sin(i*17+time)*s,s*.16,.108*(1-s*.64)));
        }
        break;
      case 9: // Titan: a spinning planet of fractured magma.
        part(stone,a,0,0,0,.38,.38,.38,time,time*.74);
        for (let i=0; i<9; i++) {
          const u = i*.698+time;
          part(gem,i%2 ? a : b,.51*cos(u),.17*cos(u)+.14*sin(u),.49*sin(u),.077,.051,.089,u,u);
        }
        break;
      case 10: // Nyx: the hypnotic eye.
        for (const side of sides) stroke(b,alpha,arc,s =>
          pos(s-.5,side*.29*sin(PI*s),.12*sin(s*PI),.079));
        part(drop,a,0,0,0,.225);
        part(voidCore,b,.025,0,.191,.056,.2,.049);
        break;
      case 11: // Kitsu: three chasing foxfires.
        for (let i=0; i<3; i++) {
          const u = i*tau/3+time;
          stroke(i ? a : b,alpha,arc,s =>
            pos(-s*1.41,(.21+s*.31)*cos(u-s*4),.31*sin(u-s*4),.135*(1-s)));
          part(drop,i ? b : a,0,.21*cos(u),.31*sin(u),.17,.104,.108);
        }
        break;
    }
    if (ranged && id !== 5) {
      // A compression front perpendicular to the direction of travel.
      ring(a,.69*alpha,x-.43*k,y,z,.08*k,.376*k,.39*k,.043*k);
    }
  }

  // The second beat of an ultimate opens behind the receiver. Eruptions
  // originate at the contact instead of following the subsequent knockback.
  function finisher(id: number, hit: Vector3, age: number) {
    const {x,y} = hit, [a,b] = colors[id];
    const reach = 1-(1-age)**4, alpha = sin(PI*age);
    if (id === 0) {
      ring(b,alpha,x,y,-.69,reach,reach,.12,.13);
      for (let i=0; i<12; i++) {
        stroke(i%2 ? a : b,alpha,arc,s => {
          const u = i*PI/6+age+.41*s*s, r = reach*(.81+s*.79);
          return at(x+r*cos(u),y+r*sin(u),-.71+.33*sin(s*PI),.19*(1-s));
        });
      }
    } else if (id === 1) {
      for (const side of sides) stroke(b,alpha,arc,s =>
        at(x+side*(.41+sin(s*2.7))*reach,.075+s*1.98*reach,-.54+.82*s,.28*(1-s*s)));
    } else if (id === 2 || id === 8) {
      for (let i=0; i<5; i++) stroke(i%2 ? b : a,alpha,arc,(s,j) => {
        const jitter = .17*sin(j*23+i*18+age*12);
        return at(x+s*((i-2)*.78+jitter)+jitter,.06+3.12*s*reach,-.62+.26*cos(j*31),.103);
      });
    } else if (id === 3) {
      stroke(b,alpha,24,(s,i) => {
        const r = reach*(i%2 ? 1.56 : .8);
        return at(x+r*cos(tau*s),y+.7*r*sin(tau*s),-.39+.21*cos(3*tau*s),.122);
      });
    } else if (id === 4 || id === 7) {
      for (let i=0; i<8; i++) stroke(i%2 ? a : b,alpha,arc,s => {
        const u = s*reach, d = u*1.62;
        return at(x+d*cos(i*2.4),.024+(4+3*sin(i)**2)*u*(1-u),-.23+.67*d*sin(i*2.4),.137*(1-u));
      });
    } else {
      for (const side of sides) ring(side > 0 ? a : b,alpha,x,y,-.51,
        reach*1.5,reach*1.43,.41,.105,id === 5 ? 3 : 6,side*(age+.24));
    }
  }

  function aftermath(id: number, hit: Vector3, age: number, power: number) {
    const {x,y,z} = hit, [a,b] = colors[id];
    const out = 1-(1-age)**3, alpha = 1-age*age, size = .82*power;
    const n = lite ? 8 : 14;
    for (let j=0; j<n; j++) {
      const f = j/(n-1), u = j*2.4, r = .5+.5*cos(j*31);
      const c = j%3 ? a : b, d = size*(.4+.85*r)*out, dx = cos(u)*d;
      const dz = sin(u)*d*.56, w = (.026+.063*r)*size*(1-age);
      const lift = sin(PI*age);
      if (id === 1 || id === 2 || id === 6 || id === 9) {
        // Each row breaks the surface in order, then sinks back into it.
        const ice = id === 2 || id === 6, q = min(1,max(0,(age-.3*f)/.7));
        const h = sin(q*PI)**.55 * (.17+.35*r)*size;
        const px = x+size*(f*2-.68), depth = -.34+.41*sin(u);
        body(ice ? gem : id === 1 ? block : stone,c,alpha,px,h*.56-.05,depth,
          .127,h*(ice ? 1.67 : 1),.167,.34-.81*f,u);
        body(ice ? gem : stone,c,alpha,px,h*(1.64+q*1.5),depth,w,w*1.6,w,u+age*4);
      } else if (id === 4 || id === 7) {
        const dy = (1.67+r)*age- (y+1.67+r)*age*age;
        body(drop,c,alpha,x+dx,y+dy,z+dz,w,w*1.56,w,u);
        body(drop,c,alpha*.78,x+dx,.021,dz,.21*lift,.037,.13*lift);
      } else if (id === 5) {
        body(block,c,alpha,x+dx,y+d*sin(u)-age*.43,z+.29*cos(2*u),w*1.73,w*.73,w,0,u);
      } else if (id === 3 || id === 8) {
        stroke(c,1-age,3,s => {
          const v = d*(.53+s*.84);
          return at(x+v*cos(u),y+v*sin(u),z+v*.24*sin(3*u),w*2*sin(s*PI));
        });
      } else {
        const angle = u+age*1.3;
        body(gem,c,alpha,x+dx,y+d*sin(u)+.52*age,z+dz,w,w*2.82,w,angle-PI/2,angle);
      }
    }
    if (id === 5) for (const side of sides) {
      ring(a,alpha,x,y,z,side*size*out,size*out,.27,.073,4,side*(age+.4));
    }
  }
  return {ring, summon, aftermath, finisher};
}
