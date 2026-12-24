// @jsxImportSource react
import { AccountBillingPage } from '../account-billing-page';
import { accountBillingInitSchema, readAuthInit } from '../init';
import { mountApp } from '../mount';

mountApp(<AccountBillingPage {...readAuthInit(accountBillingInitSchema)} />);
