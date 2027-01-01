import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import type { ModelsData } from '../../lib/models';
import { App } from './app';

import './styles.css';

declare global {
  interface Window {
    __MODELS_DATA__?: ModelsData;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('The report root is missing.');

function isModelsData(value: unknown): value is ModelsData {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'judgeModel' in value &&
    typeof value.judgeModel === 'string' &&
    'trials' in value &&
    typeof value.trials === 'number' &&
    'results' in value &&
    Array.isArray(value.results) &&
    'questions' in value &&
    Array.isArray(value.questions)
  );
}

async function loadModelsData(): Promise<ModelsData> {
  if (window.__MODELS_DATA__) return window.__MODELS_DATA__;
  const response = await fetch('./results.json');
  if (!response.ok) throw new Error(`Could not load results.json (${response.status}).`);
  const parsed: unknown = await response.json();
  if (!isModelsData(parsed)) throw new Error('results.json has an unexpected shape.');
  return parsed;
}

loadModelsData()
  .then((data) => {
    createRoot(rootElement).render(
      <StrictMode>
        <App data={data} />
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    rootElement.textContent =
      error instanceof Error ? error.message : 'Could not load the model benchmarks.';
  });
