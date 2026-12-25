import React from 'react';
import {Eye} from 'lucide-react';

const exact=new Intl.NumberFormat('vi-VN');
const brief=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1});
export function shortViews(n:number){
  if(n<1000)return exact.format(n);
  const [unit,suffix]=n>=999950000?[1e9,' tỷ']:n>=999950?[1e6,' tr']:[1e3,'k'];
  return brief.format(n/Number(unit))+suffix;
}
export function ViewCount({value=0,full=false}:{value?:number,full?:boolean}){
  const label=exact.format(value)+' lượt xem';
  return <span className="story-views" aria-label={label} title={label}>
    <Eye aria-hidden="true"/>{full?label:shortViews(value)}
  </span>;
}
