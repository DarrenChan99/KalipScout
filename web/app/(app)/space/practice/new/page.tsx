'use client';
import '@/practice/practice.css';
import dynamic from 'next/dynamic';

const Live = dynamic(() => import('@/practice/Live').then((m) => m.Live), { ssr: false });

export default function NewRunPage() {
  return <div className="pr"><Live /></div>;
}
