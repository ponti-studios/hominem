// @jsxImportSource react
import { AiUsagePage } from '../ai-usage-page';
import { aiUsageInitSchema, readAuthInit } from '../init';
import { mountApp } from '../mount';

mountApp(<AiUsagePage {...readAuthInit(aiUsageInitSchema)} />);
