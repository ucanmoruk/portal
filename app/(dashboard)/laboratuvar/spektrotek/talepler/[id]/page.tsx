'use client';
import { use } from 'react';
import Detail from '../RequestDetail';
export default function Page({params}:{params:Promise<{id:string}>}){return <Detail id={use(params).id}/>;}
