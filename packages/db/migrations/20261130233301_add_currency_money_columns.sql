-- +goose Up
-- +goose StatementBegin

-- Currency hardening, step 1 (PON-384). This only adds things: nothing reads the new columns yet.
CREATE TABLE IF NOT EXISTS app.currency_catalogue (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$' AND code <> 'XXX'),
  numeric_code text NOT NULL UNIQUE CHECK (numeric_code ~ '^[0-9]{3}$'),
  name text NOT NULL,
  minor_unit_scale smallint NOT NULL CHECK (minor_unit_scale BETWEEN 0 AND 4)
);

-- ISO 4217 list one, published 2026-09-17 by SIX. Codes with no minor unit (metals, test codes,
-- XXX) are left out.
INSERT INTO app.currency_catalogue (code, numeric_code, name, minor_unit_scale) VALUES
  ('AED', '784', 'UAE Dirham', 2),
  ('AFN', '971', 'Afghani', 2),
  ('ALL', '008', 'Lek', 2),
  ('AMD', '051', 'Armenian Dram', 2),
  ('AOA', '973', 'Kwanza', 2),
  ('ARS', '032', 'Argentine Peso', 2),
  ('AUD', '036', 'Australian Dollar', 2),
  ('AWG', '533', 'Aruban Florin', 2),
  ('AZN', '944', 'Azerbaijan Manat', 2),
  ('BAM', '977', 'Convertible Mark', 2),
  ('BBD', '052', 'Barbados Dollar', 2),
  ('BDT', '050', 'Taka', 2),
  ('BHD', '048', 'Bahraini Dinar', 3),
  ('BIF', '108', 'Burundi Franc', 0),
  ('BMD', '060', 'Bermudian Dollar', 2),
  ('BND', '096', 'Brunei Dollar', 2),
  ('BOB', '068', 'Boliviano', 2),
  ('BOV', '984', 'Mvdol', 2),
  ('BRL', '986', 'Brazilian Real', 2),
  ('BSD', '044', 'Bahamian Dollar', 2),
  ('BTN', '064', 'Ngultrum', 2),
  ('BWP', '072', 'Pula', 2),
  ('BYN', '933', 'Belarusian Ruble', 2),
  ('BZD', '084', 'Belize Dollar', 2),
  ('CAD', '124', 'Canadian Dollar', 2),
  ('CDF', '976', 'Congolese Franc', 2),
  ('CHE', '947', 'WIR Euro', 2),
  ('CHF', '756', 'Swiss Franc', 2),
  ('CHW', '948', 'WIR Franc', 2),
  ('CLF', '990', 'Unidad de Fomento', 4),
  ('CLP', '152', 'Chilean Peso', 0),
  ('CNY', '156', 'Yuan Renminbi', 2),
  ('COP', '170', 'Colombian Peso', 2),
  ('COU', '970', 'Unidad de Valor Real', 2),
  ('CRC', '188', 'Costa Rican Colon', 2),
  ('CUP', '192', 'Cuban Peso', 2),
  ('CVE', '132', 'Cabo Verde Escudo', 2),
  ('CZK', '203', 'Czech Koruna', 2),
  ('DJF', '262', 'Djibouti Franc', 0),
  ('DKK', '208', 'Danish Krone', 2),
  ('DOP', '214', 'Dominican Peso', 2),
  ('DZD', '012', 'Algerian Dinar', 2),
  ('EGP', '818', 'Egyptian Pound', 2),
  ('ERN', '232', 'Nakfa', 2),
  ('ETB', '230', 'Ethiopian Birr', 2),
  ('EUR', '978', 'Euro', 2),
  ('FJD', '242', 'Fiji Dollar', 2),
  ('FKP', '238', 'Falkland Islands Pound', 2),
  ('GBP', '826', 'Pound Sterling', 2),
  ('GEL', '981', 'Lari', 2),
  ('GHS', '936', 'Ghana Cedi', 2),
  ('GIP', '292', 'Gibraltar Pound', 2),
  ('GMD', '270', 'Dalasi', 2),
  ('GNF', '324', 'Guinean Franc', 0),
  ('GTQ', '320', 'Quetzal', 2),
  ('GYD', '328', 'Guyana Dollar', 2),
  ('HKD', '344', 'Hong Kong Dollar', 2),
  ('HNL', '340', 'Lempira', 2),
  ('HTG', '332', 'Gourde', 2),
  ('HUF', '348', 'Forint', 2),
  ('IDR', '360', 'Rupiah', 2),
  ('ILS', '376', 'New Israeli Sheqel', 2),
  ('INR', '356', 'Indian Rupee', 2),
  ('IQD', '368', 'Iraqi Dinar', 3),
  ('IRR', '364', 'Iranian Rial', 2),
  ('ISK', '352', 'Iceland Krona', 0),
  ('JMD', '388', 'Jamaican Dollar', 2),
  ('JOD', '400', 'Jordanian Dinar', 3),
  ('JPY', '392', 'Yen', 0),
  ('KES', '404', 'Kenyan Shilling', 2),
  ('KGS', '417', 'Som', 2),
  ('KHR', '116', 'Riel', 2),
  ('KMF', '174', 'Comorian Franc', 0),
  ('KPW', '408', 'North Korean Won', 2),
  ('KRW', '410', 'Won', 0),
  ('KWD', '414', 'Kuwaiti Dinar', 3),
  ('KYD', '136', 'Cayman Islands Dollar', 2),
  ('KZT', '398', 'Tenge', 2),
  ('LAK', '418', 'Lao Kip', 2),
  ('LBP', '422', 'Lebanese Pound', 2),
  ('LKR', '144', 'Sri Lanka Rupee', 2),
  ('LRD', '430', 'Liberian Dollar', 2),
  ('LSL', '426', 'Loti', 2),
  ('LYD', '434', 'Libyan Dinar', 3),
  ('MAD', '504', 'Moroccan Dirham', 2),
  ('MDL', '498', 'Moldovan Leu', 2),
  ('MGA', '969', 'Malagasy Ariary', 2),
  ('MKD', '807', 'Denar', 2),
  ('MMK', '104', 'Kyat', 2),
  ('MNT', '496', 'Tugrik', 2),
  ('MOP', '446', 'Pataca', 2),
  ('MRU', '929', 'Ouguiya', 2),
  ('MUR', '480', 'Mauritius Rupee', 2),
  ('MVR', '462', 'Rufiyaa', 2),
  ('MWK', '454', 'Malawi Kwacha', 2),
  ('MXN', '484', 'Mexican Peso', 2),
  ('MXV', '979', 'Mexican Unidad de Inversion (UDI)', 2),
  ('MYR', '458', 'Malaysian Ringgit', 2),
  ('MZN', '943', 'Mozambique Metical', 2),
  ('NAD', '516', 'Namibia Dollar', 2),
  ('NGN', '566', 'Naira', 2),
  ('NIO', '558', 'Cordoba Oro', 2),
  ('NOK', '578', 'Norwegian Krone', 2),
  ('NPR', '524', 'Nepalese Rupee', 2),
  ('NZD', '554', 'New Zealand Dollar', 2),
  ('OMR', '512', 'Rial Omani', 3),
  ('PAB', '590', 'Balboa', 2),
  ('PEN', '604', 'Sol', 2),
  ('PGK', '598', 'Kina', 2),
  ('PHP', '608', 'Philippine Peso', 2),
  ('PKR', '586', 'Pakistan Rupee', 2),
  ('PLN', '985', 'Zloty', 2),
  ('PYG', '600', 'Guarani', 0),
  ('QAR', '634', 'Qatari Rial', 2),
  ('RON', '946', 'Romanian Leu', 2),
  ('RSD', '941', 'Serbian Dinar', 2),
  ('RUB', '643', 'Russian Ruble', 2),
  ('RWF', '646', 'Rwanda Franc', 0),
  ('SAR', '682', 'Saudi Riyal', 2),
  ('SBD', '090', 'Solomon Islands Dollar', 2),
  ('SCR', '690', 'Seychelles Rupee', 2),
  ('SDG', '938', 'Sudanese Pound', 2),
  ('SEK', '752', 'Swedish Krona', 2),
  ('SGD', '702', 'Singapore Dollar', 2),
  ('SHP', '654', 'Saint Helena Pound', 2),
  ('SLE', '925', 'Leone', 2),
  ('SOS', '706', 'Somali Shilling', 2),
  ('SRD', '968', 'Surinam Dollar', 2),
  ('SSP', '728', 'South Sudanese Pound', 2),
  ('STN', '930', 'Dobra', 2),
  ('SVC', '222', 'El Salvador Colon', 2),
  ('SYP', '760', 'Syrian Pound', 2),
  ('SZL', '748', 'Lilangeni', 2),
  ('THB', '764', 'Baht', 2),
  ('TJS', '972', 'Somoni', 2),
  ('TMT', '934', 'Turkmenistan New Manat', 2),
  ('TND', '788', 'Tunisian Dinar', 3),
  ('TOP', '776', 'Pa’anga', 2),
  ('TRY', '949', 'Turkish Lira', 2),
  ('TTD', '780', 'Trinidad and Tobago Dollar', 2),
  ('TWD', '901', 'New Taiwan Dollar', 2),
  ('TZS', '834', 'Tanzanian Shilling', 2),
  ('UAH', '980', 'Hryvnia', 2),
  ('UGX', '800', 'Uganda Shilling', 0),
  ('USD', '840', 'US Dollar', 2),
  ('USN', '997', 'US Dollar (Next day)', 2),
  ('UYI', '940', 'Uruguay Peso en Unidades Indexadas (UI)', 0),
  ('UYU', '858', 'Peso Uruguayo', 2),
  ('UYW', '927', 'Unidad Previsional', 4),
  ('UZS', '860', 'Uzbekistan Sum', 2),
  ('VED', '926', 'Bolívar Soberano', 2),
  ('VES', '928', 'Bolívar Soberano', 2),
  ('VND', '704', 'Dong', 0),
  ('VUV', '548', 'Vatu', 0),
  ('WST', '882', 'Tala', 2),
  ('XAD', '396', 'Arab Accounting Dinar', 2),
  ('XAF', '950', 'CFA Franc BEAC', 0),
  ('XCD', '951', 'East Caribbean Dollar', 2),
  ('XCG', '532', 'Caribbean Guilder', 2),
  ('XOF', '952', 'CFA Franc BCEAO', 0),
  ('XPF', '953', 'CFP Franc', 0),
  ('YER', '886', 'Yemeni Rial', 2),
  ('ZAR', '710', 'Rand', 2),
  ('ZMW', '967', 'Zambian Kwacha', 2),
  ('ZWG', '924', 'Zimbabwe Gold', 2)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE app.finance_transactions
  ADD COLUMN IF NOT EXISTS original_amount_minor bigint,
  ADD COLUMN IF NOT EXISTS original_currency text REFERENCES app.currency_catalogue(code),
  ADD COLUMN IF NOT EXISTS account_amount_minor bigint,
  ADD COLUMN IF NOT EXISTS account_currency text REFERENCES app.currency_catalogue(code),
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_reason text;

ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_original_money_pair_check,
  DROP CONSTRAINT IF EXISTS finance_transactions_account_money_pair_check,
  ADD CONSTRAINT finance_transactions_original_money_pair_check
    CHECK ((original_amount_minor IS NULL) = (original_currency IS NULL)),
  ADD CONSTRAINT finance_transactions_account_money_pair_check
    CHECK ((account_amount_minor IS NULL) = (account_currency IS NULL));

-- The backfill isn't an edit, so it leaves updated_at alone.
ALTER TABLE app.finance_transactions DISABLE TRIGGER app_finance_transactions_set_updated_at;

-- Original amount: every row whose currency is known and fits that currency's decimals.
UPDATE app.finance_transactions AS t
SET original_amount_minor = (t.amount * power(10::numeric, c.minor_unit_scale))::bigint,
    original_currency = c.code
FROM app.currency_catalogue AS c
WHERE c.code = t.currency_code
  AND t.amount * power(10::numeric, c.minor_unit_scale)
      = trunc(t.amount * power(10::numeric, c.minor_unit_scale))
  AND t.original_amount_minor IS NULL;

-- Account amount from the settled amount, which is what the account was charged. It is stored
-- without a sign, so it takes the sign of the transaction. Nothing is ever converted.
UPDATE app.finance_transactions AS t
SET account_amount_minor =
      (sign(t.amount) * t.settled_amount * power(10::numeric, c.minor_unit_scale))::bigint,
    account_currency = c.code
FROM app.finance_accounts AS a
JOIN app.currency_catalogue AS c ON c.code = a.currency_code
WHERE a.id = t.account_id
  AND t.settled_currency_code = a.currency_code
  AND t.settled_amount * power(10::numeric, c.minor_unit_scale)
      = trunc(t.settled_amount * power(10::numeric, c.minor_unit_scale))
  -- A row already in the account's currency must agree with its settled amount.
  AND (t.currency_code <> a.currency_code OR t.settled_amount = abs(t.amount))
  -- A zero amount gives no sign to copy.
  AND (t.amount <> 0 OR t.settled_amount = 0)
  AND t.account_amount_minor IS NULL;

-- Without a settled amount, only a row already in the account's currency has an account amount.
UPDATE app.finance_transactions AS t
SET account_amount_minor = t.original_amount_minor,
    account_currency = t.original_currency
FROM app.finance_accounts AS a
WHERE a.id = t.account_id
  AND t.settled_amount IS NULL
  AND t.original_currency = a.currency_code
  AND t.account_amount_minor IS NULL;

UPDATE app.finance_transactions AS t
SET needs_review = true,
    review_reason = CASE
      WHEN NOT EXISTS (SELECT 1 FROM app.currency_catalogue AS c WHERE c.code = t.currency_code)
        THEN 'unknown_currency'
      WHEN t.original_amount_minor IS NULL THEN 'too_many_decimals'
      WHEN t.settled_amount IS NOT NULL THEN 'settled_amount_mismatch'
      ELSE 'differs_from_account_currency'
    END
WHERE t.original_amount_minor IS NULL OR t.account_amount_minor IS NULL;

-- Rows still labelled "manual" have no validated source. Flag them until an import matches them.
UPDATE app.finance_transactions
SET needs_review = true,
    review_reason = coalesce(review_reason, 'unvalidated_source')
WHERE source = 'manual';

ALTER TABLE app.finance_transactions ENABLE TRIGGER app_finance_transactions_set_updated_at;

CREATE INDEX IF NOT EXISTS idx_app_finance_transactions_needs_review
  ON app.finance_transactions (user_id) WHERE needs_review;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS app.idx_app_finance_transactions_needs_review;

ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_original_money_pair_check,
  DROP CONSTRAINT IF EXISTS finance_transactions_account_money_pair_check,
  DROP COLUMN IF EXISTS original_amount_minor,
  DROP COLUMN IF EXISTS original_currency,
  DROP COLUMN IF EXISTS account_amount_minor,
  DROP COLUMN IF EXISTS account_currency,
  DROP COLUMN IF EXISTS needs_review,
  DROP COLUMN IF EXISTS review_reason;

DROP TABLE IF EXISTS app.currency_catalogue;

-- +goose StatementEnd
