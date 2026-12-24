// @jsxImportSource react
import { AccountUsagePage } from '../account-usage-page';
import { accountUsageInitSchema, readAuthInit } from '../init';
import { mountApp } from '../mount';

mountApp(<AccountUsagePage {...readAuthInit(accountUsageInitSchema)} />);
