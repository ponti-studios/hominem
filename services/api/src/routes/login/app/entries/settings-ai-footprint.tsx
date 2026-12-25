// @jsxImportSource react
import { AiFootprintPage } from '../ai-footprint-page';
import { aiUsageInitSchema, readAuthInit } from '../init';
import { mountApp } from '../mount';

mountApp(<AiFootprintPage {...readAuthInit(aiUsageInitSchema)} />);
