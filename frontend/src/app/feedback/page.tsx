'use client';

import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';

const cards = [
  {
    title: 'Signaler un bug ou proposer une fonctionnalité',
    description: 'Signalez un bug ou proposez une fonctionnalité sur GitHub. Vos retours aident à faire évoluer Meetily.',
    links: [{ label: 'Ouvrir les issues GitHub', url: 'https://github.com/Zackriya-Solutions/meetily/issues/new/choose' }],
  },
  {
    title: 'Rejoignez-nous sur Discord',
    description: 'Posez vos questions, obtenez de l’aide et partagez vos idées avec la communauté qui utilise et développe Meetily.',
    links: [{ label: 'Rejoindre le serveur', url: 'https://discord.gg/crRymMQBFH' }],
  },
  {
    title: 'Retrouvez-nous sur les réseaux sociaux',
    description: 'Suivez Meetily pour les nouveautés du produit et les échanges avec la communauté.',
    links: [
      { label: 'X', url: 'https://x.com/meetilyai/', icon: 'x' },
      { label: 'Reddit', url: 'https://www.reddit.com/r/meetily/', icon: 'reddit' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/company/106363062/', icon: 'linkedin' },
      { label: 'YouTube', url: 'https://www.youtube.com/@meetily', icon: 'youtube' },
    ],
  },
  {
    title: 'Vous évaluez Meetily pour votre équipe ?',
    description: 'Découvrez les options de déploiement et d’assistance pour utiliser Meetily dans toute votre organisation.',
    links: [{ label: 'Découvrir les offres équipe', url: 'https://meetily.ai/enterprise?utm_source=open-source' }],
  },
  {
    title: 'Besoin de plus avec Meetily ?',
    description: 'Obtenez l’identification des intervenants, la détection automatique des réunions et l’accès API, CLI et MCP avec Meetily PRO.',
    links: [{ label: 'Découvrir PRO', url: 'https://meetily.ai/pro?utm_source=open-source' }],
  },
];

async function openExternalLink(url: string) {
  try {
    await invoke('open_external_url', { url });
  } catch (error) {
    console.error('Failed to open feedback link:', error);
    toast.error('Impossible d’ouvrir ce lien. Vérifiez votre navigateur par défaut et réessayez.');
  }
}

export default function FeedbackPage() {
  const router = useRouter();

  return (
    <div className="h-screen overflow-y-auto bg-gray-50">
      <div className="mx-auto w-full max-w-6xl px-8 py-8">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex items-center gap-2 rounded text-gray-600 transition-colors hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Retour
        </button>
        <h1 className="mt-6 mb-8 text-2xl font-medium text-gray-900">Envoyer un avis</h1>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-5">
          {cards.map(card => (
            <article key={card.title} className="flex min-h-40 flex-col rounded-lg border border-gray-200 bg-white p-5 pb-3">
              <h2 className="text-lg font-semibold leading-6 text-gray-900">{card.title}</h2>
              <p className="mt-2 text-sm leading-5 text-gray-500">{card.description}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-6">
                {card.links.map(link => (
                  <button
                    key={link.url}
                    type="button"
                    onClick={() => void openExternalLink(link.url)}
                    aria-label={`${link.label}`}
                    title={`${link.label}`}
                    className={`inline-flex min-h-11 items-center justify-center gap-1 rounded text-sm font-semibold text-gray-700 transition-colors hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${'icon' in link ? 'min-w-11' : ''}`}
                  >
                    {'icon' in link ? (
                      <svg aria-hidden="true" focusable="false" className="h-5 w-5">
                        <use href={`/social-icons.svg#${link.icon}`} />
                      </svg>
                    ) : (
                      <>
                        {link.label}
                        <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
                      </>
                    )}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
