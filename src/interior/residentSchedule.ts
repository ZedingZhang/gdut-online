import { SLOTS } from '../game/data';
import { TIME_SCALE, weekday } from '../game/state';
import { hash2 } from '../util/math';
import { DINING, EAST, TEACHING, type ResidentRoutes, type Venue } from './residentRoutes';

export const hours = TIME_SCALE / 3600;
export type Visit = { venue: Venue; until?: number; lecture?: boolean };
export type Trip = { at: number; visits: Visit[]; byBike: boolean };

// 相邻两位分在不同楼，走廊旁的位置按两人一排固定下来。
export const diningHall = (index: number) => DINING[index%2];
export const classroom = (index: number) => TEACHING[(index+Math.floor(index/2))%2];

/** 一人一日的出行单。用路网的米数、个人步速和下楼时间倒推离寝时间。
 * 保留同一行程中的站序，前一站有延误时也不会把人挪到下一幢楼。 */
export function schedule(routes: ResidentRoutes, day: number, index: number, floor: number, pace: number) {
  const date=day*24, weekdayClass=weekday(day)>0 && weekday(day)<6;
  const hall=diningHall(index), room=classroom(index);
  const noise=hash2(index,day+19), group=(index + 3*Math.floor((day+6)/7) + day*2) % 13;
  const slot=[0,0,0,1,1,1,2,2,3,3,3,4,4][group];
  const period=SLOTS[slot];
  const food: Visit={venue:hall};
  const lesson: Visit={venue:room, until:date+period.end, lecture:weekdayClass};
  const down = (25 + 13*(floor-1))*hours;
  const road = (a: Venue,b: Venue) => routes.path(a,b).length/pace*hours;
  const trips: Trip[] = [];
  const plan = (at: number, ...visits: Visit[]) => {
    // 同一位同学不同天、不同趟也会换出行方式。先按步行预留时间，有车再推迟出门。
    const mode=(index+2*day+3*trips.length)%5;
    const byBike=mode%2===0;
    trips.push({at:date+Math.max(6,at-down), visits:[...visits,{venue:EAST}], byBike});
  };
  const direct = period.start - road(EAST,room) - .265 - noise*.15;
  // 先到窗口、用餐、送回餐盘再去上课。路程较远的同学早一些离开宿舍。
  const via = period.start - road(EAST,hall) - road(hall,room) - .87 - noise*.16;
  const meal = (time: number) => plan(time + noise*.47 - road(EAST,hall),food);
  if (group < 3) {
    plan(direct,lesson,food);
    meal(17.45);
  } else if (group < 6) {
    if (group===3 || group===4) plan(via,food,lesson);
    else plan(direct,lesson);
    meal(18.03);
  } else if (group < 8) {
    meal(7.35);
    plan(direct,lesson,food);
  } else if (group < 11) {
    meal(7.73);
    plan(via,food,lesson);
  } else {
    meal(11.37);
    plan(direct,lesson);
  }
  return trips;
}
