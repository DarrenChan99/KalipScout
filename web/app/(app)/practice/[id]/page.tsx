'use client';
import '@/practice/practice.css';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';

const RunPage = dynamic(() => import('@/practice/RunPage').then((m) => m.RunPage), { ssr: false });

export default function RunRoute() {
  const { id } = useParams<{ id: string }>();
  return <RunPage id={id} />;
}
