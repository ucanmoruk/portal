'use client';
import { use } from 'react';
import Detail from '../QuoteDetail';
export default function Page({params}:{params:Promise<{id:string}>}){return <Detail quoteId={use(params).id}/>;}
