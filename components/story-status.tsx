import React from 'react';

export const statusNames = {ongoing:'Đang Ra', completed:'Hoàn Thành'};

export function StoryStatus({status}:{status?:string}){
  const state = status==='completed'?'completed':'ongoing';
  return <span className={'cc-state '+state}>{statusNames[state]}</span>;
}
