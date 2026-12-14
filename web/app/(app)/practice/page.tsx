'use client';
// Practice runs (spec 013). The views read localStorage at import, so they load client-only.
import '@/practice/practice.css';
import dynamic from 'next/dynamic';

const List = dynamic(() => import('@/practice/List').then((m) => m.List), { ssr: false });

export default function PracticePage() {
  return <List />;
}
