# Audit Report - Phased Finance CRM Audit

**Phase:** Phase 0 baseline completed; Phase 1 approved and committed; Phase 2 implemented; Phase 3 finance-integrity remediation through FI-08 completed
**Branch:** `audit-phase-3` (based on `audit-phase-2` at `30b00c2`; Phase 1: `audit-phase-1`; Phase 0 baseline: `audit-phase-0`)
**Scope:** every file under `app/`, `routes/`, `config/`, `database/`, `resources/`, `tests/`, plus `.env.example`.  
**Status:** Phase 0 was read-only. Phase 1 stock removal is approved and committed. Phase 2 findings A-01 through A-08, the duplicate-SKU test failure, approved product-validation fixes, and application-level cross-table SKU enforcement are implemented on `audit-phase-2`. Phase 3 findings FI-01 through FI-08 have approved remediation commits; FI-09 remains unverified because the SQLite test driver cannot establish production concurrency behavior. The dashboard proposal updates `FRONTEND_API_GUIDE.md`; `FRONTEND_API_GUIDE_by_frontend_dev.md` remains untracked and unmodified. No dashboard application code or migration has been created.

## Phase 0 outcome

All 180 in-scope text files were read in full. `database/database.sqlite` is a binary database: its table names/schema metadata were queried read-only, but stored rows were intentionally not read. It is therefore marked **Not reviewed** for file-content coverage. This is 180/181 files reviewed (99.45%); Phase 0 cannot claim 100% file-content coverage while the binary database remains unread.

| File | Status | Lines |
|---|---|---:|
| `.env.example` | Reviewed | 86 |
| `app/Events/InvoiceGenerated.php` | Reviewed | 16 |
| `app/Http/Controllers/Api/V1/AccountController.php` | Reviewed | 335 |
| `app/Http/Controllers/Api/V1/AccountingDocumentMappingController.php` | Reviewed | 91 |
| `app/Http/Controllers/Api/V1/AccountingPeriodController.php` | Reviewed | 91 |
| `app/Http/Controllers/Api/V1/AccountingReportController.php` | Reviewed | 136 |
| `app/Http/Controllers/Api/V1/ApprovalController.php` | Reviewed | 71 |
| `app/Http/Controllers/Api/V1/AuditLogController.php` | Reviewed | 23 |
| `app/Http/Controllers/Api/V1/AuthController.php` | Reviewed | 517 |
| `app/Http/Controllers/Api/V1/BranchController.php` | Reviewed | 115 |
| `app/Http/Controllers/Api/V1/CompanyController.php` | Reviewed | 256 |
| `app/Http/Controllers/Api/V1/ComplianceController.php` | Reviewed | 183 |
| `app/Http/Controllers/Api/V1/DashboardController.php` | Reviewed | 171 |
| `app/Http/Controllers/Api/V1/DataExchangeController.php` | Reviewed | 284 |
| `app/Http/Controllers/Api/V1/FinancialYearController.php` | Reviewed | 195 |
| `app/Http/Controllers/Api/V1/InventoryController.php` | Reviewed | 233 |
| `app/Http/Controllers/Api/V1/JournalEntryController.php` | Reviewed | 135 |
| `app/Http/Controllers/Api/V1/LegalEntityController.php` | Reviewed | 121 |
| `app/Http/Controllers/Api/V1/MasterDataController.php` | Reviewed | 170 |
| `app/Http/Controllers/Api/V1/MemberController.php` | Reviewed | 292 |
| `app/Http/Controllers/Api/V1/OpenApiController.php` | Reviewed | 21 |
| `app/Http/Controllers/Api/V1/PartyController.php` | Reviewed | 214 |
| `app/Http/Controllers/Api/V1/PaymentController.php` | Reviewed | 292 |
| `app/Http/Controllers/Api/V1/PaymentMethodController.php` | Reviewed | 137 |
| `app/Http/Controllers/Api/V1/PriceListController.php` | Reviewed | 276 |
| `app/Http/Controllers/Api/V1/ProductController.php` | Reviewed | 385 |
| `app/Http/Controllers/Api/V1/PurchaseDocumentController.php` | Reviewed | 12 |
| `app/Http/Controllers/Api/V1/RazorpayWebhookController.php` | Reviewed | 96 |
| `app/Http/Controllers/Api/V1/SalesDocumentController.php` | Reviewed | 12 |
| `app/Http/Controllers/Api/V1/TradingDocumentController.php` | Reviewed | 433 |
| `app/Http/Controllers/Api/V1/WarehouseController.php` | Reviewed | 278 |
| `app/Http/Controllers/Controller.php` | Reviewed | 59 |
| `app/Http/Middleware/ApiHardeningHeaders.php` | Reviewed | 68 |
| `app/Http/Middleware/CompanyPermissionMiddleware.php` | Reviewed | 39 |
| `app/Http/Middleware/EnforceTokenLifetime.php` | Reviewed | 41 |
| `app/Http/Middleware/EnsureCompanyAccess.php` | Reviewed | 39 |
| `app/Http/Middleware/NormalizeBooleanInputs.php` | Reviewed | 54 |
| `app/Http/Middleware/RequirePasswordChange.php` | Reviewed | 24 |
| `app/Jobs/SendInvoiceGeneratedEmails.php` | Reviewed | 110 |
| `app/Jobs/SendPaymentReminder.php` | Reviewed | 64 |
| `app/Jobs/SendTradingDocumentEmail.php` | Reviewed | 63 |
| `app/Listeners/SendInvoiceGeneratedEmails.php` | Reviewed | 16 |
| `app/Mail/InvoiceAdminMail.php` | Reviewed | 37 |
| `app/Mail/InvoiceCustomerMail.php` | Reviewed | 37 |
| `app/Mail/MemberInvitationMail.php` | Reviewed | 37 |
| `app/Models/Account.php` | Reviewed | 51 |
| `app/Models/AccountingDocumentMapping.php` | Reviewed | 104 |
| `app/Models/AccountingPeriodLock.php` | Reviewed | 38 |
| `app/Models/ApprovalRequest.php` | Reviewed | 47 |
| `app/Models/AuditLog.php` | Reviewed | 46 |
| `app/Models/Branch.php` | Reviewed | 30 |
| `app/Models/Company.php` | Reviewed | 136 |
| `app/Models/ComplianceSubmission.php` | Reviewed | 36 |
| `app/Models/DocumentSequence.php` | Reviewed | 16 |
| `app/Models/DocumentShareDelivery.php` | Reviewed | 32 |
| `app/Models/EmailLog.php` | Reviewed | 24 |
| `app/Models/FinancialYear.php` | Reviewed | 44 |
| `app/Models/GstState.php` | Reviewed | 17 |
| `app/Models/HsnSacCode.php` | Reviewed | 11 |
| `app/Models/InventoryBatch.php` | Reviewed | 28 |
| `app/Models/InventoryMovement.php` | Reviewed | 58 |
| `app/Models/InventoryReorderLevel.php` | Reviewed | 27 |
| `app/Models/InventorySerial.php` | Reviewed | 23 |
| `app/Models/JournalEntry.php` | Reviewed | 58 |
| `app/Models/JournalLine.php` | Reviewed | 42 |
| `app/Models/LegalEntity.php` | Reviewed | 48 |
| `app/Models/OpeningStock.php` | Reviewed | 38 |
| `app/Models/Party.php` | Reviewed | 31 |
| `app/Models/PartyAddress.php` | Reviewed | 27 |
| `app/Models/Payment.php` | Reviewed | 68 |
| `app/Models/PaymentAllocation.php` | Reviewed | 37 |
| `app/Models/PaymentGatewayOrder.php` | Reviewed | 39 |
| `app/Models/PaymentMethod.php` | Reviewed | 34 |
| `app/Models/PaymentReminder.php` | Reviewed | 30 |
| `app/Models/PriceList.php` | Reviewed | 35 |
| `app/Models/PriceListItem.php` | Reviewed | 22 |
| `app/Models/Product.php` | Reviewed | 55 |
| `app/Models/ProductVariant.php` | Reviewed | 44 |
| `app/Models/SellerSettings.php` | Reviewed | 21 |
| `app/Models/TaxRate.php` | Reviewed | 28 |
| `app/Models/TradingDocument.php` | Reviewed | 148 |
| `app/Models/TradingDocumentLine.php` | Reviewed | 71 |
| `app/Models/Unit.php` | Reviewed | 16 |
| `app/Models/User.php` | Reviewed | 70 |
| `app/Models/Warehouse.php` | Reviewed | 33 |
| `app/Providers/AppServiceProvider.php` | Reviewed | 54 |
| `app/Rules/ValidGstin.php` | Reviewed | 38 |
| `app/Services/AccountingDocumentMappingService.php` | Reviewed | 68 |
| `app/Services/AmountInWords.php` | Reviewed | 73 |
| `app/Services/ApprovalWorkflowService.php` | Reviewed | 272 |
| `app/Services/AuditLogger.php` | Reviewed | 86 |
| `app/Services/CompanyProvisioner.php` | Reviewed | 80 |
| `app/Services/CompanyRoleManager.php` | Reviewed | 206 |
| `app/Services/ComplianceReportCache.php` | Reviewed | 33 |
| `app/Services/ComplianceService.php` | Reviewed | 393 |
| `app/Services/CsvImportService.php` | Reviewed | 316 |
| `app/Services/GstinDetailsService.php` | Reviewed | 115 |
| `app/Services/GstinValidator.php` | Reviewed | 24 |
| `app/Services/InventoryService.php` | Reviewed | 706 |
| `app/Services/InvoicePdfRenderer.php` | Reviewed | 88 |
| `app/Services/JournalEntryService.php` | Reviewed | 325 |
| `app/Services/PaymentService.php` | Reviewed | 697 |
| `app/Services/RazorpayOrderService.php` | Reviewed | 159 |
| `app/Services/SanctumTokenAbilities.php` | Reviewed | 85 |
| `app/Services/TokenRevocationService.php` | Reviewed | 42 |
| `app/Services/TradingDocumentService.php` | Reviewed | 1289 |
| `config/app.php` | Reviewed | 128 |
| `config/auth.php` | Reviewed | 126 |
| `config/cache.php` | Reviewed | 118 |
| `config/cors.php` | Reviewed | 15 |
| `config/database.php` | Reviewed | 185 |
| `config/filesystems.php` | Reviewed | 82 |
| `config/logging.php` | Reviewed | 133 |
| `config/mail.php` | Reviewed | 119 |
| `config/permission.php` | Reviewed | 207 |
| `config/queue.php` | Reviewed | 130 |
| `config/services.php` | Reviewed | 52 |
| `config/session.php` | Reviewed | 218 |
| `database/.gitignore` | Reviewed | 2 |
| `database/database.sqlite` | Not reviewed (binary data; schema metadata only) | 0 |
| `database/factories/UserFactory.php` | Reviewed | 46 |
| `database/migrations/0001_01_01_000000_create_users_table.php` | Reviewed | 50 |
| `database/migrations/0001_01_01_000001_create_cache_table.php` | Reviewed | 36 |
| `database/migrations/0001_01_01_000002_create_jobs_table.php` | Reviewed | 58 |
| `database/migrations/2026_10_31_052432_create_permission_tables.php` | Reviewed | 135 |
| `database/migrations/2026_10_31_052432_create_personal_access_tokens_table.php` | Reviewed | 34 |
| `database/migrations/2026_10_31_052433_create_foundation_tables.php` | Reviewed | 131 |
| `database/migrations/2026_10_31_060000_create_commerce_master_tables.php` | Reviewed | 167 |
| `database/migrations/2026_10_31_070000_create_accounting_engine_tables.php` | Reviewed | 126 |
| `database/migrations/2026_10_31_080000_create_sales_purchase_tables.php` | Reviewed | 146 |
| `database/migrations/2026_10_31_090000_create_payment_tables.php` | Reviewed | 140 |
| `database/migrations/2026_10_31_100000_create_inventory_tables.php` | Reviewed | 147 |
| `database/migrations/2026_10_31_110000_create_compliance_tables.php` | Reviewed | 56 |
| `database/migrations/2026_10_31_120000_create_output_delivery_tables.php` | Reviewed | 56 |
| `database/migrations/2026_11_02_120000_scope_existing_sanctum_tokens.php` | Reviewed | 48 |
| `database/migrations/2026_11_13_000001_add_auth_security_and_audit_chain.php` | Reviewed | 110 |
| `database/migrations/2026_11_13_000002_create_auth_revoked_tokens_table.php` | Reviewed | 24 |
| `database/migrations/2026_11_13_000003_create_approval_workflows.php` | Reviewed | 85 |
| `database/migrations/2026_11_13_000004_create_legal_entities.php` | Reviewed | 86 |
| `database/migrations/2026_11_20_000001_remove_auth_challenge_schema.php` | Reviewed | 31 |
| `database/migrations/2026_11_24_000001_add_gst_document_extensions.php` | Reviewed | 104 |
| `database/migrations/2026_11_24_000002_enforce_invoice_field_whitelist.php` | Reviewed | 150 |
| `database/migrations/2026_11_24_000003_remove_extra_email_log_columns.php` | Reviewed | 50 |
| `database/migrations/2026_11_24_170000_add_default_warehouse_to_existing_companies.php` | Reviewed | 27 |
| `database/migrations/2026_11_25_000001_add_company_branding_and_bank_details.php` | Reviewed | 41 |
| `database/migrations/2026_11_25_000002_sync_company_seller_settings.php` | Reviewed | 54 |
| `database/migrations/2026_11_25_000003_add_invoice_default_notes_and_terms.php` | Reviewed | 46 |
| `database/migrations/2026_11_25_000004_add_terms_to_trading_documents.php` | Reviewed | 30 |
| `database/migrations/2026_11_26_000005_create_payment_methods_table.php` | Reviewed | 58 |
| `database/migrations/2026_11_26_000006_add_payment_account_defaults.php` | Reviewed | 42 |
| `database/seeders/DatabaseSeeder.php` | Reviewed | 14 |
| `database/seeders/FoundationSeeder.php` | Reviewed | 125 |
| `resources/css/app.css` | Reviewed | 12 |
| `resources/js/app.js` | Reviewed | 2 |
| `resources/js/bootstrap.js` | Reviewed | 5 |
| `resources/openapi.json` | Reviewed | 377 |
| `resources/views/accept-invitation.blade.php` | Reviewed | 70 |
| `resources/views/emails/invoice/admin.blade.php` | Reviewed | 7 |
| `resources/views/emails/invoice/customer.blade.php` | Reviewed | 5 |
| `resources/views/emails/member-invitation.blade.php` | Reviewed | 20 |
| `resources/views/pdf/invoice.blade.php` | Reviewed | 125 |
| `resources/views/welcome.blade.php` | Reviewed | 278 |
| `routes/api.php` | Reviewed | 244 |
| `routes/console.php` | Reviewed | 97 |
| `routes/web.php` | Reviewed | 12 |
| `tests/Feature/AuthSecurityTest.php` | Reviewed | 317 |
| `tests/Feature/DashboardTest.php` | Reviewed | 62 |
| `tests/Feature/ExampleTest.php` | Reviewed | 20 |
| `tests/Feature/LegalEntityTest.php` | Reviewed | 78 |
| `tests/Feature/PhaseEightOutputIntegrationsTest.php` | Reviewed | 295 |
| `tests/Feature/PhaseFivePaymentsTest.php` | Reviewed | 589 |
| `tests/Feature/PhaseFourSalesPurchasesTest.php` | Reviewed | 462 |
| `tests/Feature/PhaseNineHardeningTest.php` | Reviewed | 98 |
| `tests/Feature/PhaseOneFoundationTest.php` | Reviewed | 401 |
| `tests/Feature/PhaseSevenComplianceTest.php` | Reviewed | 322 |
| `tests/Feature/PhaseSixInventoryTest.php` | Reviewed | 412 |
| `tests/Feature/PhaseThreeAccountingEngineTest.php` | Reviewed | 363 |
| `tests/Feature/PhaseTwoMasterDataTest.php` | Reviewed | 329 |
| `tests/TestCase.php` | Reviewed | 19 |
| `tests/Unit/ExampleTest.php` | Reviewed | 17 |
| `tests/Unit/GstDocumentExtensionsTest.php` | Reviewed | 26 |

### Phase 3 coverage addendum

The Phase 0 table above is the historical baseline. The following Phase 3 additions were also read in full; line counts reflect the current `audit-phase-3` tree. Existing files modified during Phase 3 are listed so their current contents are accounted for. The SQLite database remains not reviewed for row contents.

| File | Status | Current lines |
|---|---|---:|
| `.env.example` | Reviewed, updated | 87 |
| `app/Http/Controllers/Api/V1/RazorpayWebhookController.php` | Reviewed, updated | 140 |
| `app/Models/PaymentAllocationRequest.php` | Reviewed, added | 21 |
| `app/Models/PaymentGatewayOrder.php` | Reviewed, updated | 44 |
| `app/Models/RazorpayWebhookEvent.php` | Reviewed, added | 44 |
| `app/Services/FinanceReconciliationService.php` | Reviewed, added | 161 |
| `app/Services/RazorpayOrderExpiryService.php` | Reviewed, added | 81 |
| `app/Services/RazorpayOrderService.php` | Reviewed, updated | 174 |
| `app/Services/RazorpayWebhookService.php` | Reviewed, added | 246 |
| `config/services.php` | Reviewed, updated | 52 |
| `database/migrations/2026_11_27_000002_create_payment_allocation_requests_table.php` | Reviewed, added | 30 |
| `database/migrations/2026_11_27_000003_add_allow_self_approval_to_companies.php` | Reviewed, added | 22 |
| `database/migrations/2026_11_27_000004_add_razorpay_webhook_reconciliation.php` | Reviewed, added | 55 |
| `routes/console.php` | Reviewed, updated | 129 |
| `tests/Feature/FinanceMigrationReversibilityTest.php` | Reviewed, added | 60 |
| `tests/Feature/PhaseFivePaymentsTest.php` | Reviewed, updated | 1219 |

## Runtime and project map

| Item | Observed value | Evidence
|---|---|---|
| PHP CLI | 8.2.12 | `php -v`; `php artisan about` |
| Laravel | 12.70.2 | `php artisan about` |
| Composer | 2.9.2 | `composer --version`; `php artisan about` |
| Authentication | Laravel Sanctum bearer tokens; session guard also configured | `composer.json`/lock; `config/auth.php`; runtime |
| Authorization | Spatie Laravel Permission 6.25.0 with Teams enabled | `config/permission.php`; `php artisan about` |
| Direct runtime packages | See below | `composer.json` |
| Exact dependency inventory | 122 locked packages (production and dev) | `composer.lock` |
| Runtime environment reported | `local`, debug enabled; MySQL; sync queue; file cache/session; SMTP | `php artisan about` |

### Direct Composer requirements

**Runtime (`require`):**
- `barryvdh/laravel-dompdf`: `3.1.2`
- `laravel/framework`: `^12.0`
- `laravel/sanctum`: `^4.3`
- `laravel/tinker`: `^2.10.1`
- `openspout/openspout`: `4.23.1`
- `php`: `^8.2`
- `predis/predis`: `^3.7`
- `spatie/laravel-permission`: `^6.25`

**Development (`require-dev`):**
- `fakerphp/faker`: `^1.23`
- `laravel/pail`: `^1.2.2`
- `laravel/pint`: `^1.24`
- `laravel/sail`: `^1.41`
- `mockery/mockery`: `^1.6`
- `nunomaduro/collision`: `^8.6`
- `phpunit/phpunit`: `^11.5.50`

### All locked packages

| Package | Locked version |
|---|---|
| `barryvdh/laravel-dompdf` | `v3.1.2` |
| `brick/math` | `0.14.8` |
| `carbonphp/carbon-doctrine-types` | `3.2.1` |
| `dflydev/dot-access-data` | `v3.0.3` |
| `doctrine/inflector` | `2.1.1` |
| `doctrine/lexer` | `3.0.3` |
| `dompdf/dompdf` | `v3.1.6` |
| `dompdf/php-font-lib` | `1.0.2` |
| `dompdf/php-svg-lib` | `1.0.2` |
| `dragonmantank/cron-expression` | `v3.6.1` |
| `egulias/email-validator` | `4.0.4` |
| `fakerphp/faker` | `v1.24.1` |
| `filp/whoops` | `2.18.7` |
| `fruitcake/php-cors` | `v1.4.0` |
| `graham-campbell/result-type` | `v1.2.0` |
| `guzzlehttp/guzzle` | `7.16.1` |
| `guzzlehttp/promises` | `2.6.0` |
| `guzzlehttp/psr7` | `2.13.2` |
| `guzzlehttp/uri-template` | `v1.0.11` |
| `hamcrest/hamcrest-php` | `v3.0.0` |
| `laravel/framework` | `v12.70.2` |
| `laravel/pail` | `v1.2.7` |
| `laravel/pint` | `v1.30.4` |
| `laravel/prompts` | `v0.3.26` |
| `laravel/sail` | `v1.69.0` |
| `laravel/sanctum` | `v4.3.3` |
| `laravel/serializable-closure` | `v2.1.0` |
| `laravel/tinker` | `v2.11.1` |
| `league/commonmark` | `2.10.6` |
| `league/config` | `v1.2.0` |
| `league/flysystem` | `3.36.0` |
| `league/flysystem-local` | `3.35.3` |
| `league/mime-type-detection` | `1.17.0` |
| `league/uri` | `7.9.1` |
| `league/uri-interfaces` | `7.9.1` |
| `masterminds/html5` | `2.12.0` |
| `mockery/mockery` | `1.6.15` |
| `monolog/monolog` | `3.12.1` |
| `myclabs/deep-copy` | `1.14.0` |
| `nesbot/carbon` | `3.15.1` |
| `nette/schema` | `v1.4.0` |
| `nette/utils` | `v4.1.6` |
| `nikic/php-parser` | `v5.9.0` |
| `nunomaduro/collision` | `v8.9.5` |
| `nunomaduro/termwind` | `v2.4.0` |
| `openspout/openspout` | `v4.23.1` |
| `phar-io/manifest` | `2.0.4` |
| `phar-io/version` | `3.2.1` |
| `phpoption/phpoption` | `1.10.0` |
| `phpunit/php-code-coverage` | `11.0.12` |
| `phpunit/php-file-iterator` | `5.1.1` |
| `phpunit/php-invoker` | `5.0.1` |
| `phpunit/php-text-template` | `4.0.1` |
| `phpunit/php-timer` | `7.0.1` |
| `phpunit/phpunit` | `11.5.57` |
| `predis/predis` | `v3.7.1` |
| `psr/clock` | `1.0.0` |
| `psr/container` | `2.0.2` |
| `psr/event-dispatcher` | `1.0.0` |
| `psr/http-client` | `1.0.3` |
| `psr/http-factory` | `1.1.0` |
| `psr/http-message` | `2.0` |
| `psr/log` | `3.0.2` |
| `psr/simple-cache` | `3.0.0` |
| `psy/psysh` | `v0.12.24` |
| `ralouphie/getallheaders` | `3.0.3` |
| `ramsey/collection` | `2.1.1` |
| `ramsey/uuid` | `4.9.4` |
| `sabberworm/php-css-parser` | `v9.5.0` |
| `sebastian/cli-parser` | `3.0.2` |
| `sebastian/code-unit` | `3.0.3` |
| `sebastian/code-unit-reverse-lookup` | `4.0.1` |
| `sebastian/comparator` | `6.3.3` |
| `sebastian/complexity` | `4.0.1` |
| `sebastian/diff` | `6.0.2` |
| `sebastian/environment` | `7.2.1` |
| `sebastian/exporter` | `6.3.2` |
| `sebastian/global-state` | `7.0.2` |
| `sebastian/lines-of-code` | `3.0.1` |
| `sebastian/object-enumerator` | `6.0.1` |
| `sebastian/object-reflector` | `4.0.1` |
| `sebastian/recursion-context` | `6.0.3` |
| `sebastian/type` | `5.1.3` |
| `sebastian/version` | `5.0.2` |
| `spatie/laravel-permission` | `6.25.0` |
| `staabm/side-effects-detector` | `1.0.5` |
| `symfony/clock` | `v7.4.21` |
| `symfony/console` | `v7.4.22` |
| `symfony/css-selector` | `v7.4.22` |
| `symfony/deprecation-contracts` | `v3.7.1` |
| `symfony/error-handler` | `v7.4.22` |
| `symfony/event-dispatcher` | `v7.4.17` |
| `symfony/event-dispatcher-contracts` | `v3.7.1` |
| `symfony/finder` | `v7.4.22` |
| `symfony/http-foundation` | `v7.4.22` |
| `symfony/http-kernel` | `v7.4.22` |
| `symfony/mailer` | `v7.4.22` |
| `symfony/mime` | `v7.4.22` |
| `symfony/polyfill-ctype` | `v1.37.0` |
| `symfony/polyfill-intl-grapheme` | `v1.43.3` |
| `symfony/polyfill-intl-idn` | `v1.43.0` |
| `symfony/polyfill-intl-normalizer` | `v1.43.0` |
| `symfony/polyfill-mbstring` | `v1.43.3` |
| `symfony/polyfill-php80` | `v1.43.0` |
| `symfony/polyfill-php83` | `v1.43.0` |
| `symfony/polyfill-php84` | `v1.43.0` |
| `symfony/polyfill-php85` | `v1.43.0` |
| `symfony/polyfill-time` | `v1.42.0` |
| `symfony/polyfill-uuid` | `v1.43.0` |
| `symfony/process` | `v7.4.22` |
| `symfony/routing` | `v7.4.22` |
| `symfony/service-contracts` | `v3.7.3` |
| `symfony/string` | `v7.4.22` |
| `symfony/translation` | `v7.4.22` |
| `symfony/translation-contracts` | `v3.7.1` |
| `symfony/uid` | `v7.4.21` |
| `symfony/var-dumper` | `v7.4.22` |
| `symfony/yaml` | `v7.4.22` |
| `theseer/tokenizer` | `1.3.1` |
| `tijsverkoyen/css-to-inline-styles` | `v2.4.0` |
| `vlucas/phpdotenv` | `v5.8.0` |
| `voku/portable-ascii` | `2.1.1` |

## Phase 0 baseline checks (recorded before Phase 1 changes)

| Check | Result | Evidence / notes |
|---|---|---|
| `php artisan test` | **FAIL**: 58 passed, 9 failed (853 assertions) | Run during Phase 0; no test code changed. |
| `vendor\bin\pint --test` | **FAIL** (exit code 1) | Dry run; no formatting changes applied. |
| `composer audit` | **FAIL**: 14 advisories affecting 6 packages | `laravel/framework`, `symfony/http-foundation`, `symfony/http-kernel`, `symfony/mailer`, `symfony/routing`, `symfony/yaml`. |

### Test failures observed

- `PhaseEightOutputIntegrationsTest::test_issued_invoice_can_be_downloaded_and_shared_without_blocking_for_email`: expected the invoice PDF at the path asserted by the test; no file was present there.
- `PhaseFivePaymentsTest::test_vendor_payment_is_created_only_after_separate_release_approval`: expected HTTP 202, received 201.
- Five `PhaseSixInventoryTest` cases fail: four due to unavailable warehouse routes (404), and the automatic-warehouse case also receives `null` for `warehouse_id`.
- `PhaseTwoMasterDataTest::test_products_services_and_variants_use_company_masters`: duplicate-SKU case expected 422, received 201.
- `PhaseTwoMasterDataTest::test_price_lists_bulk_upsert_and_warehouse_opening_stock_are_bounded`: warehouse route returned 404.

## Phase boundary and outstanding work

- Phase 0 remains a historical baseline, including its initial test failures and file-coverage accounting. It is not the final security, finance-integrity, performance, or code-quality audit.
- Phase 1 is complete and its authoritative implementation/validation record is appended below. The earlier Phase 1 inventory and migration preview are retained as pre-implementation history only; statements there such as "not created or run" describe that earlier snapshot and are superseded by the completion record.
- Phases 2–6 have not been completed.
- The Phase 1 branch is `audit-phase-1`. Pre-existing staged finance changes were preserved; stock-removal changes remain in the existing worktree.

## Phase 1 — Pre-removal stock/inventory inventory (historical snapshot)

> The following inventory, impact analysis, and migration preview were captured before implementation. They document the pre-removal state and approval discussion, not the current code. The authoritative current state and validation results are in "Phase 1 — Implementation completion and verification" at the end of this report.

### Scope and route reality

The case-insensitive repository search covered `app/`, `routes/`, `config/`, `database/`, `resources/`, `tests/`, `README.md`, `FRONTEND_API_GUIDE.md`, Postman collections, `.env.example`, and this report. It found matching references in 34 files; all are inventoried below. No stock/warehouse references were found in `config/`, `resources/` (including `resources/openapi.json`), `.env.example`, policies, FormRequests, factories, dashboard/report controllers, or `routes/api.php`. The only files under `tests/` with stock-specific references are the three listed below.

**Important:** `php artisan route:list --path=warehouses --json` and `--path=inventory --json` both reported no matching routes. `routes/api.php` (lines 1–244) does not register either controller. Thus the warehouse and inventory endpoints advertised by the docs and Postman currently return 404; their controller code is orphaned. Sales/purchase document routes are registered, and their request/response/service behavior still includes stock-related fields/effects.

Actions below are recommendations for the later removal step, not changes made in this step. **ENTANGLED** means the file participates in finance document data, tax/totals, numbering, journals, or document lifecycle and must be edited surgically to preserve those behaviors.

### Complete reference inventory

| File:line | What it is | Action (Delete / Edit / Keep) | Risk |
|---|---|---|---|
| `app/Http/Controllers/Api/V1/DataExchangeController.php:53,67,102,116` | Product CSV/XLSX exports include `tracking_mode`. | Edit | Remove only the stock column; keep the products import/export endpoints and finance master fields. The exported file header changes. |
| `app/Http/Controllers/Api/V1/InventoryController.php:19-228` | Stock, low-stock, movement, batch, serial, and reorder-level handlers. | Delete | These handlers are not routed today. Keep unrelated product and accounting endpoints untouched. |
| `app/Http/Controllers/Api/V1/ProductController.php:76` | Quick-created service is assigned the fixed `tracking_mode=none`; product `show` serializes the model field. | Edit | Remove the obsolete field assignment and ensure product responses no longer depend on a dropped column. Keep Products, variants, HSN/SAC and tax data. |
| `app/Http/Controllers/Api/V1/TradingDocumentController.php:109-122,170,382-400,423` | **ENTANGLED**: issue/create/update validation accepts `warehouse_id`; line validation accepts serial entries; document detail eager-loads `warehouse`. | Edit | Remove only stock fields/relationship and retain finance validation, approval, issue, tax, totals, and response fields. Changes affect registered sales/purchase document APIs. |
| `app/Http/Controllers/Api/V1/WarehouseController.php:18-267` | Warehouse CRUD/archive and opening-stock read/upsert handlers. | Delete | No route currently exposes these handlers; their documented endpoints already 404. |
| `app/Models/Company.php:86-88,121-123` | Company warehouse and inventory-movement relationships. | Edit | Remove these relationships only; preserve company, journal, payment, document, and other finance relationships. |
| `app/Models/InventoryBatch.php:8-25` | Batch entity and movement relation. | Delete | Inventory-only model. |
| `app/Models/InventoryMovement.php:8-45` | Stock movement model, warehouse/batch/document relations. | Delete | Inventory-only model; its document foreign keys mean its table must be dropped before referenced finance tables are considered. |
| `app/Models/InventoryReorderLevel.php:8-19` | Per-warehouse reorder threshold model. | Delete | Inventory-only model. |
| `app/Models/InventorySerial.php:8-19` | Serialized inventory model. | Delete | Inventory-only model. |
| `app/Models/OpeningStock.php:8-29` | Opening quantity/cost and batch/expiry/serial attributes. | Delete | Inventory-only data; current local table is empty, but other environments must be checked before data removal. |
| `app/Models/Product.php:22` | `tracking_mode` mass-assignable field. | Edit | Remove only this inventory attribute; retain the product master and finance-facing HSN/SAC/tax information. |
| `app/Models/ProductVariant.php:34-41` | Inventory movement and opening-stock relationships. | Edit | Remove only inventory relationships; preserve variants/SKUs used by price lists and invoices. |
| `app/Models/TradingDocument.php:15,118-120` | **ENTANGLED**: `warehouse_id` fillable attribute and warehouse relation. | Edit | Remove stock-only model data while preserving document totals, dates, status, journal, parties, and line items. The FK/schema conflict is described below. |
| `app/Models/Warehouse.php:8-30` | Warehouse model and opening-stock/movement relationships. | Delete | No API route currently exposes it, but a finance document FK still references its table. |
| `app/Services/CompanyProvisioner.php:59-65` | Creates a default `MAIN` warehouse for every new company. | Edit | Stop provisioning a warehouse; retain all company, chart-of-account, and finance setup. |
| `app/Services/CompanyRoleManager.php:13-16,32,53-95` | Declares and assigns `warehouse.*`, `opening_stock.*`, and `inventory.*` permissions to company roles. | Edit | Remove those permission names from role sets and permission enumeration without changing finance permissions. Existing permission rows/assignments need migration cleanup. |
| `app/Services/CsvImportService.php:75-129` | Product CSV/XLSX import requires and validates `tracking_mode`, including service-only restrictions. | Edit | Remove this import column/rule only; preserve SKU uniqueness, product type, HSN/SAC, unit and tax validation. |
| `app/Services/InventoryService.php:6-105,120-198,207-268,274-353,359-689` | Stock balances, movement/batch/serial operations, opening stock, reorder calculations and stock validation. | Delete | The class is called from finance document issue. Remove the call and stock-only validation without removing transaction, journal, numbering, tax, totals, period-lock, approval, or audit behavior. It does not post COGS/valuation journals. |
| `app/Services/TradingDocumentService.php:90-109,162-184,200-228,303-309,406,541-546,618-620,970-1065,1165-1226` | **ENTANGLED**: warehouse validation/persistence, stock issue call, conversion copy, and line batch/expiry/serial validation/persistence share the finance document service. | Edit | Preserve financial line calculation, tax, totals, document numbering, journal posting, DB transaction, issue status, return quantity checks, approvals/period locks and audit. Remove stock-only branches and `InventoryService::postDocument()` at line 309. Conversion should continue to copy finance-relevant source data, not `warehouse_id`. |
| `database/migrations/2026_10_31_060000_create_commerce_master_tables.php:108-131,152-153` | Creates `warehouses` and `opening_stocks` plus indexes/FKs; legacy `down()` drops them. | Keep | Do not edit an applied migration. Add any cleanup as a new migration. |
| `database/migrations/2026_10_31_080000_create_sales_purchase_tables.php:39` | **ENTANGLED**: adds nullable `trading_documents.warehouse_id` FK to `warehouses`. | Keep | Do not edit this historical migration. This FK prevents dropping `warehouses` without altering the finance document table in a new migration. |
| `database/migrations/2026_10_31_100000_create_inventory_tables.php:14-138` | Adds `products.tracking_mode`, `opening_stocks` batch metadata, `trading_document_lines` batch/expiry/serial fields, inventory tables and permissions. | Keep | Do not edit an applied migration. Removing the line/product fields requires altering existing finance/master tables in a new migration. |
| `database/migrations/2026_11_24_170000_add_default_warehouse_to_existing_companies.php:11-24` | Provisions `MAIN` warehouse for existing companies; intentionally keeps it on rollback. | Keep | Historical migration only; new code/migration must supersede its behavior. |
| `database/seeders/FoundationSeeder.php:112-118` | Creates a default `MAIN` warehouse during seeding. | Edit | Stop creating warehouse records; retain user/company/permission and finance seeding. |
| `AUDIT_REPORT.md:368-473` | Phase 0 records warehouse-route test failures; this section is the current removal inventory. | Edit | Keep the findings and phase evidence current; documentation only. |
| `README.md:12,37,115-116,133-143,155,161,164` | Claims inventory feature/routes, test steps, stock side effects, stock concurrency, and inventory cutover/reconciliation. | Edit | Remove or rewrite stock-specific claims; retain finance/accounting and general migration documentation. |
| `FRONTEND_API_GUIDE.md:317-318,368,482,598-629,727,814,931-997,1057,1089-1093,1126,1139-1155,1160,1228` | Permission matrix, warehouse/opening-stock contract, invoice warehouse guidance, inventory section, stock line fields, import header, role setup and Postman links. | Edit | Frontend contract must be updated in sync. Keep product/price-list/HSN/SAC and financial invoice guidance; remove only stock behavior and references. |
| `postman/phase2-masters.postman_collection.json:5,29,244-286,323-330` | Mixed master-data collection includes warehouse creation and opening stock alongside product/price-list requests. | Edit | Delete warehouse/opening-stock requests and variable; retain price-list/master tests. |
| `postman/phase6-inventory.postman_collection.json:4-619` | Dedicated inventory workflow collection: warehouse, stock issue, batches, serials and reorder thresholds. | Delete | All inventory-specific requests are obsolete; no finance regression coverage should be lost from this collection. |
| `postman/phase8-output-integrations.postman_collection.json:230` | Product-import request includes `tracking_mode`. | Edit | Remove the obsolete CSV/XLSX field, preserving the remaining product import example. |
| `tests/Feature/PhaseSixInventoryTest.php:12-395` | Warehouse validation, stock movements, low-stock, batch/serial and inventory API tests. | Delete | Inventory-only suite. Finance issue/tax/payment behavior has separate tests and is not asserted here except for warehouse/stock behavior. |
| `tests/Feature/PhaseTwoMasterDataTest.php:207-262` | One combined test covers price-list bulk upsert and warehouse opening stock. | Edit | Split/remove only the warehouse/opening-stock assertions; keep the independent price-list assertions in this test. |
| `tests/Feature/PhaseEightOutputIntegrationsTest.php:149` | Product import fixture includes the `tracking_mode` header. | Edit | Remove that header/value and retain import/export regression coverage. |

### Side effects in finance flows (ENTANGLED)

- Issue path: `TradingDocumentService.php:286-309` handles locked-period/date checks and return quantity checks, obtains the document number, posts the accounting journal, then calls `InventoryService::postDocument()` at line 309 before updating issue state. Removal must leave all finance behavior and transaction boundaries intact while removing only the stock call.
- Draft/create/update and conversion: `TradingDocumentService.php:90-109,200-228,406` validates/persists `warehouse_id`; conversion copies the source warehouse. Line tax/amount calculations are separate and must remain.
- Document lines: `TradingDocumentService.php:618-620,1165-1226` persists and validates stock batch/expiry/serial metadata beside HSN/SAC, quantity, unit price, tax and calculated amounts. Remove only the stock fields and checks.
- Cancellation: `TradingDocumentService.php:422-438` changes document status and blocks cancellation when an accounting journal exists; it does not call an inventory reversal. Whether a stock-movement document with no journal can reach this path needs verification before making any claim that a cancelled document currently leaves a live movement.
- Conversion does not issue stock itself; it creates a draft and currently carries `warehouse_id`. Stock posting occurs on issue.
- The service README explicitly says inventory does not post stock valuation/COGS accounting. No inventory-based dashboard or finance report was found; stock reports are only in the orphaned inventory controller/service.

### Database tables and columns

| Table/column | Current purpose | Removal status / migration concern |
|---|---|---|
| `inventory_movements` | Stock receipts/issues/returns and unit-cost snapshots. | Drop; drop before `inventory_batches` due FK and before any referenced finance tables are altered. |
| `inventory_batches` | Per-warehouse batch number and expiry. | Drop after movements. |
| `inventory_serials` | Serialized units and status per warehouse. | Drop. |
| `inventory_reorder_levels` | Reorder thresholds. | Drop. |
| `opening_stocks` | Opening quantity, cost, date and (added later) batch/expiry/serial metadata. | Drop; drop before `warehouses`. |
| `warehouses` | Company/branch/name/code/address/active warehouse master. | Drop only after removing its FK from `trading_documents.warehouse_id`; this requires altering a finance table. |
| `products.tracking_mode` | `none`/`batch`/`serial` mode. | Stock-only column; removing it alters the product master table. |
| `trading_documents.warehouse_id` | Nullable warehouse FK. | Stock-only column on a finance table; current FK uses `RESTRICT` and blocks dropping `warehouses`. |
| `trading_document_lines.batch_number`, `expiry_date`, `serial_numbers` | Stock metadata on invoice/return lines. | Stock-only columns on a finance table; dropping them alters an existing finance table. |

**Migration proposal (not created or run):** a new cleanup migration would archive the stock-only finance-column values, remove the `trading_documents.warehouse_id` FK before its column, remove stock-only line/product metadata, and rename the stock/warehouse tables to backup names in dependency order so `down()` can restore the original schemas and data. No finance amounts, tax fields, journals, payments, or accounting tables would be dropped. The user approved this stock-only finance-schema scope, including removal of `expiry_date` only where it is stock/batch expiry; no other date columns may be changed. No migration file has been created or run.

Local SQLite counts only (no row values read): `warehouses`, `opening_stocks`, `inventory_batches`, `inventory_movements`, `inventory_serials`, `inventory_reorder_levels`, `products`, `product_variants`, `trading_documents`, and `trading_document_lines` each contain 0 rows. The affected finance-column checks also returned 0 non-null values each. The database is nevertheless populated (`users`: 1, `companies`: 1, `accounts`: 14, `audit_logs`: 1). The file is `database/database.sqlite`, 794,624 bytes, ignored by `database/.gitignore` (`*.sqlite*`) and **not tracked in Git**. It contains application records, but whether these are real customer/production records cannot be determined from counts alone. Its `migrations` table contains 18 applied migrations, latest `2026_11_13_000004_create_legal_entities`; 11 migration files currently in the repository are not applied there. Therefore local PRAGMA output is evidence about this SQLite file only; the schema diff below is derived from the current migration chain, not inferred from that stale local schema.

### Tests to remove or edit; finance-test dependency

- **Delete:** `tests/Feature/PhaseSixInventoryTest.php` in full; all its cases assert warehouse/inventory behavior.
- **Edit:** `tests/Feature/PhaseTwoMasterDataTest.php::test_price_lists_bulk_upsert_and_warehouse_opening_stock_are_bounded` (lines 207-262): preserve price-list create/upsert assertions, remove warehouse/opening-stock steps, and rename the test to match its remaining purpose.
- **Edit:** `tests/Feature/PhaseEightOutputIntegrationsTest.php` product-import fixture (line 149): remove `tracking_mode` from the CSV/XLSX header and sample.
- **Edit:** the mixed Phase 2 Postman collection to keep price-list coverage; remove the dedicated Phase 6 collection and remove `tracking_mode` from the Phase 8 import example.
- Finance-flow tests do not assert stock behavior: `tests/Feature/PhaseFourSalesPurchasesTest.php:29,49,84,107,217,261,289,333,380` creates service variants; `tests/Feature/PhaseFivePaymentsTest.php:273,378,513` uses service variants; and `tests/Feature/PhaseSevenComplianceTest.php:28,112,148,259` uses service variants. Search found no other finance test with warehouse, inventory, stock, batch, serial, or tracking-mode references. The mixed Phase 2 test's product is used for the price-list assertions; its stock assertions are separate. No Phase 3/4/5/7 finance test depends on inventory movements or stock availability.

### Exact frontend/API changes to communicate

1. **No currently registered warehouse/inventory routes disappear**: `/warehouses`, `/warehouses/{id}/opening-stock`, and `/inventory/{stock,movements,batches,serials,low-stock,reorder-levels}` are described in the guide but are not registered now and return 404. The corresponding controller classes and Postman/docs content are stale.
2. **Registered finance document contract changes (ENTANGLED):** remove `warehouse_id` from sales/purchase document create/update and issue request bodies; remove `warehouse_id` and the `warehouse` object from document detail responses; remove line `batch_number`, `expiry_date`, and `serial_numbers` from request/response data. Keep all finance document routes, tax and monetary fields, document lifecycle fields, and response structure otherwise unchanged.
3. **Product transfer files:** remove `tracking_mode` from `/data-exchange/import/products` CSV/XLSX headers and `/data-exchange/export/products.csv` and `.xlsx` columns. The product JSON create/update validation does not accept `tracking_mode`; `ProductController::show` currently serializes the model field, so remove that response field when the column is removed. Product, variant, SKU, price-list, HSN/SAC and tax master contracts remain.
4. Update the frontend guide and Postman examples in the same implementation change. No route rename or unrelated response-shape change is proposed.

### Step-1 completion and approval gate

The requested reference inventory, migration dependency analysis, test impact, API delta and SQLite status are recorded above. No application code, route, test, migration, database row or Postman file was changed or deleted. The user approved removal of stock-specific finance columns/FKs under the stated preservation and archival limits. Migration code and the parity test are not created yet; the `expiry_date` interpretation is confirmed below.

### Phase 1 follow-up — approved schema scope, column-data check, and diff

The user selected removal of stock-specific columns/FKs from finance tables, with these constraints: preserve all financial, tax, total, rate, currency, date, status, party, account, and journal data; archive removed values and stock tables; make `down()` restore them; do not run a migration; show code and schema diff before any drop. These constraints are recorded as approval of the schema scope, not approval to execute a migration.

Read-only checks on the local SQLite database found **0 non-null values** in each proposed finance-column removal candidate: `products.tracking_mode` (0), `trading_documents.warehouse_id` (0), and `trading_document_lines.batch_number` (0), `expiry_date` (0), and `serial_numbers` (0). The related tables `warehouses`, `opening_stocks`, `inventory_batches`, `inventory_movements`, `inventory_serials`, and `inventory_reorder_levels` each have 0 rows in this local database. These counts do not establish counts in any other database; the same checks must be run against the intended deployment DB immediately before a migration, with non-null counts and values reported before execution.

#### Before/after schema diff (only changed finance/master tables)

`products` (product master):

- Before: `id, company_id, type, name, sku, description, unit_id, hsn_sac_code_id, tax_rate_id, is_active, created_at, updated_at, tracking_mode`
- Proposed after: same columns, without `tracking_mode`.
- No finance amount/tax/account columns are changed.

`trading_documents` (finance document header; latest migration chain):

- Before: `id, company_id, financial_year_id, branch_id, party_id, warehouse_id, source_document_id, journal_entry_id, direction, document_type, copy_label, document_number, document_date, due_date, place_of_supply, supply_category, reverse_charge, reference, notes, terms, tds_rate_id, tcs_rate_id, tds_rate, tcs_rate, status, subtotal, cgst_total, sgst_total, igst_total, cess_total, tds_total, tcs_total, grand_total, paid_amount, balance, idempotency_key, request_hash, created_by, issued_by, issued_at, payment_mode, paid_on, notification_sent_at, approval_status, approval_requested_by, approval_requested_at, approved_by, approved_at, rejection_reason, created_at, updated_at`
- Proposed after: same columns, without `warehouse_id`; its `RESTRICT` FK to `warehouses` is removed first.
- The document date, due date, `paid_on`, status, financial/tax totals, balance, payment/approval fields, party, journal, copy label, terms, and all other columns remain unchanged. `valid_until`, introduced in an earlier migration as a quote validity date, is already removed by the existing invoice-whitelist migration and is not altered by this proposal.

`trading_document_lines` (finance invoice/document lines; latest migration chain):

- Before: `id, company_id, trading_document_id, product_variant_id, tax_rate_id, cess_rate_id, line_number, description, item_name, sku, hsn_sac_code, unit_code, quantity, unit_price, discount_percent, taxable_amount, tax_rate, cgst_amount, sgst_amount, igst_amount, cess_rate, cess_amount, line_total, created_at, updated_at, batch_number, expiry_date, serial_numbers`
- Proposed after: same columns, without `batch_number`, `expiry_date`, and `serial_numbers`.
- **`quantity` is not a stock-only column here:** it is the financial document line quantity used by invoice calculations, so it remains unchanged. All unit-price, discount, tax, and line-total fields remain unchanged.

No other finance tables are to be altered. `payments`, `journal_entries`, `journal_lines`, accounts, and accounting-period tables remain schema-identical. Renamed stock/warehouse backup tables are retained for rollback; they are not finance tables.

`expiry_date` use is confirmed by `database/migrations/2026_10_31_100000_create_inventory_tables.php:23,31,43`, `app/Services/TradingDocumentService.php:1207`, and `app/Services/InventoryService.php:385-457`: it is a batch/product-expiry date used for batch receipts, expiry matching, and expired-stock checks. No application use identifies it as quotation validity or a payment/finance date. `opening_stocks.expiry_date` and `inventory_batches.expiry_date` are also exclusively stock expiry fields and will remain intact in their archived tables. The separate quote-validity field `valid_until` was removed by the existing migration `2026_11_24_000002_enforce_invoice_field_whitelist.php:32-37`; it is not being touched. `document_date`, `due_date`, `paid_on`, and other financial dates remain unchanged.

The six stock tables are archived by renaming their original tables, preserving each complete schema, index, FK, and row for `down()`:

| Active table before | Columns preserved in archive | Active name after |
|---|---|---|
| `warehouses` | `id, company_id, branch_id, name, code, address, is_active, created_at, updated_at` | `stock_archive_warehouses` |
| `opening_stocks` | `id, company_id, warehouse_id, product_variant_id, quantity, unit_cost, as_of_date, created_at, updated_at, batch_number, expiry_date, serial_numbers` | `stock_archive_opening_stocks` |
| `inventory_batches` | `id, company_id, warehouse_id, product_variant_id, batch_number, expiry_date, created_at, updated_at` | `stock_archive_inventory_batches` |
| `inventory_movements` | `id, company_id, warehouse_id, product_variant_id, inventory_batch_id, trading_document_id, trading_document_line_id, movement_type, movement_date, quantity, unit_cost, serial_number, created_at, updated_at` | `stock_archive_inventory_movements` |
| `inventory_serials` | `id, company_id, product_variant_id, warehouse_id, serial_number, status, created_at, updated_at` | `stock_archive_inventory_serials` |
| `inventory_reorder_levels` | `id, company_id, warehouse_id, product_variant_id, reorder_level, created_at, updated_at` | `stock_archive_inventory_reorder_levels` |

These are the original columns defined by migrations `2026_10_31_060000_create_commerce_master_tables.php:108-131` and `2026_10_31_100000_create_inventory_tables.php:36-105`; table constraints and indexes are preserved by renaming. The original table names disappear from the active schema. Three additional archive tables preserve values removed from `products.tracking_mode`, `trading_documents.warehouse_id`, and `trading_document_lines.batch_number/expiry_date/serial_numbers`; their schemas are `product_id + tracking_mode`, `document_id + warehouse_id`, and `line_id + batch_number + expiry_date + serial_numbers`, respectively. Permission grants for the six stock permissions must also be archived before deleting their rows; `permissions`, `role_has_permissions`, and `model_has_permissions` schemas remain unchanged. The migration's `down()` restores those values and the original FK after restoring the archived tables.

The proposed finance-parity regression test will issue a GST invoice, create and allocate a receipt, snapshot invoice totals/tax fields, payment/allocation rows, journal entries/lines, and the trial-balance response; it will compare that snapshot after migration `up()` and after `down()`, and verify archived stock metadata is restored. The test and migration file are not created or run yet; the user requested review of the proposed migration code/schema diff first.

#### Migration code preview (not an executable migration file)

The following is the proposed schema-migration core. It archives the values before dropping columns and renames complete stock tables to backup names, so rollback can restore the original schemas and rows. Permission-row archival/cleanup will be included in the implementation migration after the stock permission table pivots are handled alongside the code changes.

```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

return new class extends Migration
{
    private const TABLE_ARCHIVES = [
        'inventory_movements' => 'stock_archive_inventory_movements',
        'inventory_batches' => 'stock_archive_inventory_batches',
        'inventory_serials' => 'stock_archive_inventory_serials',
        'inventory_reorder_levels' => 'stock_archive_inventory_reorder_levels',
        'opening_stocks' => 'stock_archive_opening_stocks',
        'warehouses' => 'stock_archive_warehouses',
    ];

    public function up(): void
    {
        $this->assertExpectedSchema();
        $this->createColumnArchives();
        $this->archiveRows('products', 'stock_archive_product_tracking_mode', 'id', 'product_id', ['tracking_mode']);
        $this->archiveRows('trading_documents', 'stock_archive_document_warehouse', 'id', 'document_id', ['warehouse_id']);
        $this->archiveRows(
            'trading_document_lines',
            'stock_archive_document_line_tracking',
            'id',
            'line_id',
            ['batch_number', 'expiry_date', 'serial_numbers'],
        );

        Schema::table('trading_documents', function (Blueprint $table): void {
            $table->dropForeign(['warehouse_id']);
        });
        Schema::table('trading_documents', fn (Blueprint $table) => $table->dropColumn('warehouse_id'));
        Schema::table('trading_document_lines', fn (Blueprint $table) => $table->dropColumn([
            'batch_number', 'expiry_date', 'serial_numbers',
        ]));
        Schema::table('products', fn (Blueprint $table) => $table->dropColumn('tracking_mode'));

        foreach (self::TABLE_ARCHIVES as $table => $archive) {
            Schema::rename($table, $archive);
        }
    }

    public function down(): void
    {
        foreach (array_reverse(self::TABLE_ARCHIVES, true) as $table => $archive) {
            Schema::rename($archive, $table);
        }

        Schema::table('products', fn (Blueprint $table) => $table->string('tracking_mode', 10)->default('none')->after('is_active'));
        Schema::table('trading_documents', fn (Blueprint $table) => $table->foreignId('warehouse_id')->nullable()->after('party_id'));
        Schema::table('trading_document_lines', function (Blueprint $table): void {
            $table->string('batch_number', 80)->nullable();
            $table->date('expiry_date')->nullable();
            $table->json('serial_numbers')->nullable();
        });

        $this->restoreRows('stock_archive_product_tracking_mode', 'products', 'product_id', 'id', ['tracking_mode']);
        $this->restoreRows('stock_archive_document_warehouse', 'trading_documents', 'document_id', 'id', ['warehouse_id']);
        $this->restoreRows(
            'stock_archive_document_line_tracking',
            'trading_document_lines',
            'line_id',
            'id',
            ['batch_number', 'expiry_date', 'serial_numbers'],
        );

        Schema::table('trading_documents', function (Blueprint $table): void {
            $table->foreign('warehouse_id')->references('id')->on('warehouses')->restrictOnDelete();
        });

        Schema::drop('stock_archive_document_line_tracking');
        Schema::drop('stock_archive_document_warehouse');
        Schema::drop('stock_archive_product_tracking_mode');
    }

    private function assertExpectedSchema(): void
    {
        foreach (['products', 'trading_documents', 'trading_document_lines', ...array_keys(self::TABLE_ARCHIVES)] as $table) {
            if (! Schema::hasTable($table)) {
                throw new RuntimeException("Expected table {$table} is missing; inventory removal stopped.");
            }
        }

        foreach ([
            'products' => ['tracking_mode'],
            'trading_documents' => ['warehouse_id'],
            'trading_document_lines' => ['batch_number', 'expiry_date', 'serial_numbers'],
        ] as $table => $columns) {
            foreach ($columns as $column) {
                if (! Schema::hasColumn($table, $column)) {
                    throw new RuntimeException("Expected column {$table}.{$column} is missing; inventory removal stopped.");
                }
            }
        }

        foreach ([
            'stock_archive_product_tracking_mode',
            'stock_archive_document_warehouse',
            'stock_archive_document_line_tracking',
            ...array_values(self::TABLE_ARCHIVES),
        ] as $table) {
            if (Schema::hasTable($table)) {
                throw new RuntimeException("Archive table {$table} already exists; inventory removal stopped.");
            }
        }
    }

    private function createColumnArchives(): void
    {
        Schema::create('stock_archive_product_tracking_mode', function (Blueprint $table): void {
            $table->unsignedBigInteger('product_id')->primary();
            $table->string('tracking_mode', 10);
        });
        Schema::create('stock_archive_document_warehouse', function (Blueprint $table): void {
            $table->unsignedBigInteger('document_id')->primary();
            $table->unsignedBigInteger('warehouse_id')->nullable();
        });
        Schema::create('stock_archive_document_line_tracking', function (Blueprint $table): void {
            $table->unsignedBigInteger('line_id')->primary();
            $table->string('batch_number', 80)->nullable();
            $table->date('expiry_date')->nullable();
            $table->json('serial_numbers')->nullable();
        });
    }

    private function archiveRows(string $source, string $archive, string $sourceKey, string $archiveKey, array $columns): void
    {
        DB::table($source)
            ->select(array_merge([$sourceKey], $columns))
            ->orderBy($sourceKey)
            ->chunkById(500, function ($rows) use ($archive, $sourceKey, $archiveKey, $columns): void {
                $archived = $rows->map(function (object $row) use ($sourceKey, $archiveKey, $columns): array {
                    $value = [$archiveKey => $row->{$sourceKey}];
                    foreach ($columns as $column) {
                        $value[$column] = $row->{$column};
                    }

                    return $value;
                })->all();

                if ($archived !== []) {
                    DB::table($archive)->insert($archived);
                }
            }, $sourceKey);
    }

    private function restoreRows(string $archive, string $target, string $archiveKey, string $targetKey, array $columns): void
    {
        DB::table($archive)
            ->orderBy($archiveKey)
            ->chunkById(500, function ($rows) use ($target, $archiveKey, $targetKey, $columns): void {
                foreach ($rows as $row) {
                    $values = [];
                    foreach ($columns as $column) {
                        $values[$column] = $row->{$column};
                    }
                    DB::table($target)->where($targetKey, $row->{$archiveKey})->update($values);
                }
            }, $archiveKey);
    }
};
```

This preview records the pre-implementation proposal only. The actual reversible migration and implementation verification are documented below.

## Phase 1 — Implementation completion and verification (authoritative current state)

**Status:** Implemented and approved on `audit-phase-1`. Phase 1 did not change finance calculations, tax amounts, payment allocations, journals, or ledger schemas.

### Changes made

- Deleted the unregistered inventory/warehouse controllers, `InventoryService`, the six stock/warehouse models, the stock-only `PhaseSixInventoryTest`, and the dedicated Phase 6 Postman collection. Kept Products, product variants, price lists, HSN/SAC, tax masters, and all registered sales/purchase routes.
- Removed stock validation, persistence, lifecycle effects, response relationships, provisioning, and product-transfer fields from the trading-document/product/import-export paths. The finance calculation and posting behavior remains covered by the parity test in [PhaseFivePaymentsTest.php:374](./tests/Feature/PhaseFivePaymentsTest.php#L374).
- Removed stock grants from the active role permission sets in [CompanyRoleManager.php:48](./app/Services/CompanyRoleManager.php#L48). Historical permission-list helpers remain because unchanged earlier migrations call them; the cleanup migration archives and removes the resulting permission rows and grants.
- Updated [FRONTEND_API_GUIDE.md:670](./FRONTEND_API_GUIDE.md#L670), README, and Postman examples. No registered route was removed or renamed: the warehouse/inventory endpoints were already unregistered and returned 404.
- Added [StockRemovalMigrationTest.php:47](./tests/Feature/StockRemovalMigrationTest.php#L47) as a committed regression for the legacy `MAIN` backfill plus archive/rollback data preservation. It creates its own SQLite `:memory:` connection rather than altering the feature suite's or local database.

### Current API contract changes

| API area | Removed request/response data | Preserved |
|---|---|---|
| Sales/purchase documents | `warehouse_id` in create/update/issue request bodies and converted-draft data; `warehouse_id` and `warehouse` relationship in responses; line `batch_number`, `expiry_date`, `serial_numbers` | Routes, response envelope, finance fields, dates, taxes, totals, status, approvals, journals, and payment behavior |
| Products | `tracking_mode` from product records/responses | Product/variant, SKU, price-list, HSN/SAC and tax fields |
| Product CSV/XLSX exchange | `tracking_mode` header/value in import/export | Import/export endpoints and all other product columns |
| Warehouse/inventory APIs | No active route change; the documented routes were not registered before removal | All registered finance and master-data routes |

### Database migration and data preservation

- Added reversible [2026_11_27_000001_archive_removed_stock_features.php:29](./database/migrations/2026_11_27_000001_archive_removed_stock_features.php#L29). `up()` archives stock-only values and grants before altering the schema; `down()` restores the archived tables, values, FK, permissions, and grants ([migration rollback logic](./database/migrations/2026_11_27_000001_archive_removed_stock_features.php#L73)).
- The only active finance/master columns removed are `products.tracking_mode`, `trading_documents.warehouse_id` (including its `RESTRICT` FK), and `trading_document_lines.batch_number`, `expiry_date`, and `serial_numbers`. The six stock tables are renamed intact to `stock_archive_warehouses`, `stock_archive_opening_stocks`, `stock_archive_inventory_batches`, `stock_archive_inventory_movements`, `stock_archive_inventory_serials`, and `stock_archive_inventory_reorder_levels`. Three column archives and three permission/pivot archives are added. No monetary, tax, journal, payment, or accounting table/column was changed.
- The only historical migration edited was [2026_11_24_170000_add_default_warehouse_to_existing_companies.php:9](./database/migrations/2026_11_24_170000_add_default_warehouse_to_existing_companies.php#L9), with approval. Its schema is untouched; the `Company::warehouses()->firstOrCreate()` insertion was replaced by `DB::table('warehouses')->insertOrIgnore()` with the same company/code/name/address/active values and timestamps. An original staged-tree run and a current-code run produced the same row values (timestamps were populated independently in each run). No other migration references a removed stock model, service, or relationship; earlier migrations that use `Company` and `CompanyRoleManager` still have those classes and their historical helper methods.
- Schema comparison: the baseline was migrated from staged pre-removal tree `7aa0ff3971b8c1b605ceb1583e8395c1800b8068`; the current code was freshly migrated after removal. Both databases were temporary SQLite files under the session validation directory, not `database/database.sqlite` or any configured persistent database. The complete comparison found exactly six stock tables removed/renamed, the three stock-only column groups removed, and the one warehouse FK removed. All shared-table indexes matched; no unexpected shared-schema differences were found.
- Reversibility test on the throwaway SQLite database seeded one row in each stock table, stock values in each removed finance/master column, six stock permissions, six role grants, and two model grants. `up()` archived all of them (`ARCHIVE_ASSERTIONS=passed`); `down()` restored all rows, fields, permissions, and grants (`ROLLBACK_ASSERTIONS=passed`) and removed temporary column/permission archives. The displayed connection before each migration was `sqlite` and the explicitly named throwaway `current.sqlite`.
- `php artisan migrate:fresh --force` completed all 30 migrations on the guarded throwaway database after removal. It was never run against the configured MySQL connection or local persistent SQLite file. The local `database/database.sqlite` was not modified; whether its existing records are real customer data remains unknown, as recorded in the Phase 0 snapshot.

### Regression and phase-end checks

| Check | Result | Evidence |
|---|---|---|
| Finance parity regression | **PASS** — 1 test, 83 assertions | [PhaseFivePaymentsTest.php:374](./tests/Feature/PhaseFivePaymentsTest.php#L374): domestic sales/purchase invoices each total 118.00 (100.00 subtotal, 9.00 CGST, 9.00 SGST); receipt/disbursement and allocations; four balanced journals; trial balance 226.00 debit/credit and exact account rows. |
| Migration round-trip regression | **PASS** — 1 test, 34 assertions | [StockRemovalMigrationTest.php:47](./tests/Feature/StockRemovalMigrationTest.php#L47): validates the backfill row, all six renamed stock tables, removed-column archives, permission/pivot archives, and `down()` restoration. Its output confirms `connection:sqlite; database=:memory:`. |
| Full `php artisan test` | **61 passed, 3 failed** (936 assertions) | The parity and migration tests passed. The three remaining failures match the Phase 0 baseline: PDF storage-path expectation at [PhaseEightOutputIntegrationsTest.php:40](./tests/Feature/PhaseEightOutputIntegrationsTest.php#L40); expected 202 vs actual 201 in [PhaseFivePaymentsTest.php:223](./tests/Feature/PhaseFivePaymentsTest.php#L223); duplicate-SKU expected 422 vs actual 201 in [PhaseTwoMasterDataTest.php:151](./tests/Feature/PhaseTwoMasterDataTest.php#L151). These are not Phase 1 changes and remain for their designated phases. |
| Pint | **PASS** — targeted Phase 1 PHP files formatted and `vendor\\bin\\pint --test` exited 0 | Covered the changed controllers, models, services, migration(s), seeder, and feature tests, including [TradingDocumentService.php:512](./app/Services/TradingDocumentService.php#L512). |
| `composer audit` | **FAIL** — 14 advisories across 6 packages | `laravel/framework`, `symfony/http-foundation`, `symfony/http-kernel`, `symfony/mailer`, `symfony/routing`, and `symfony/yaml`; dependency remediation remains Phase 2. |

The parity test initially exposed an undefined `$index` after removal of stock-only line validation. The loop index is retained for finance validation errors and line numbering in [TradingDocumentService.php:512](./app/Services/TradingDocumentService.php#L512); the regression test then passed. This was the only stock-removal-coupled test defect found.

No remaining finance test depends on inventory availability or stock movements. The new parity test asserts sales/purchase tax, totals, allocations, journals, and trial balance without stock behavior; the other sales, accounting, payment, and compliance flow tests also pass in the final suite.

### Phase 1 commits

- `20a9751` — Add finance API payment foundations
- `be5d09c` — Test finance parity after stock removal
- `a8560c8` — Archive removed stock schema reversibly
- `52f9938` — Remove stock behavior from finance workflows
- `360c820` — Remove inventory-specific feature tests

### Approval gate

Phase 1 implementation, temporary-database migration proof, schema comparison, rollback proof, parity regression, Pint, Composer audit, and commit history are recorded above. Phase 1 was approved before the Phase 2 work documented below.

## Phase 2 — Finding remediation

**Status:** Implemented on `audit-phase-2`; awaiting approval before Phase 3. No route was renamed and no API response shape was changed.

| Finding | Status | Change and evidence |
|---|---|---|
| A-02 | **Fixed** | Removed the `admin@gmail.com` / `admin` default. [FoundationSeeder.php:23](./database/seeders/FoundationSeeder.php#L23) reads `ADMIN_SEED_PASSWORD` through [config/app.php:43](./config/app.php#L43); [FoundationSeeder.php:26](./database/seeders/FoundationSeeder.php#L26) throws outside local/testing if missing and [FoundationSeeder.php:41](./database/seeders/FoundationSeeder.php#L41) forces `must_change_password=true` without overwriting an existing password. Regression tests: `AuthSecurityTest::test_seeded_admin_has_a_company_and_reseeding_preserves_password_changes` ([line 27](./tests/Feature/AuthSecurityTest.php#L27)) and `AuthSecurityTest::test_admin_seed_requires_a_password_outside_local_and_testing` ([line 76](./tests/Feature/AuthSecurityTest.php#L76)). Commit: `1ec7a7e`. |
| A-01 | **Fixed** | [CompanyPermissionMiddleware.php:22](./app/Http/Middleware/CompanyPermissionMiddleware.php#L22) rejects a non-wildcard token without the selected company's ability before parent role/permission checks. Regression tests: `PhaseOneFoundationTest::test_company_scoped_tokens_cannot_switch_company_but_scoped_and_wildcard_tokens_work` ([line 356](./tests/Feature/PhaseOneFoundationTest.php#L356)) and `PhaseOneFoundationTest::test_creator_must_refresh_token_scope_before_accessing_a_new_company` ([line 61](./tests/Feature/PhaseOneFoundationTest.php#L61)). The latter reflects the required fresh login after adding a company. Commits: `55d2dff`, with guide and existing-token regression follow-up `9beb30f`. |
| A-03 | **Fixed** | [AuthController.php:437](./app/Http/Controllers/Api/V1/AuthController.php#L437) applies the configured lockout threshold uniformly; the administrator exemption and its now-unused helper were removed. Regression tests: `AuthSecurityTest::test_admin_account_is_locked_after_configured_failed_attempts` ([line 134](./tests/Feature/AuthSecurityTest.php#L134)) and `AuthSecurityTest::test_login_lockout_and_api_errors_include_stable_code_and_request_id` ([line 156](./tests/Feature/AuthSecurityTest.php#L156)). Commit: `3545db1`. |
| A-04 | **Fixed** | [AppServiceProvider.php:29](./app/Providers/AppServiceProvider.php#L29) fails application boot when production has debug enabled. Regression test: `PhaseNineHardeningTest::test_production_boot_rejects_debug_mode` ([line 100](./tests/Feature/PhaseNineHardeningTest.php#L100)). Set live `.env` to `APP_ENV=production` and `APP_DEBUG=false`. Commit: `3446f6f`. |
| A-05 | **Fixed** | [composer.lock:1298](./composer.lock#L1298) upgrades Laravel from `v12.70.2` to `v12.74.0`; affected Symfony packages (`http-foundation`, `http-kernel`, `mailer`, `routing`, and `yaml`) are `v7.4.24` ([lockfile entries](./composer.lock#L4621)). `composer audit`: **no security vulnerability advisories found**. Full regression: `php artisan test`, 67 tests and 1,001 assertions passed. Standalone dependency commit: `6627229`. No advisories remain to explain. |
| A-07 | **Fixed** | A pending payment approval is not a posted payment, so **202 Accepted** is the correct status. [PaymentController.php:250](./app/Http/Controllers/Api/V1/PaymentController.php#L250) returns 202 for a new pending request and 200 for replay; a direct posted payment returns 201/200. Regression test `PhaseFivePaymentsTest::test_vendor_payment_is_created_only_after_separate_release_approval` ([line 205](./tests/Feature/PhaseFivePaymentsTest.php#L205)) uses an accountant maker, asserts the pending approval/no payment row, and verifies a distinct approver posts it. [FRONTEND_API_GUIDE.md:734](./FRONTEND_API_GUIDE.md#L734) documents the contract. Commit: `62df285`. |
| A-08 | **Resolved — stale path assertion** | The renderer already stores private PDFs under the configured disk using a content-hash path ([InvoicePdfRenderer.php:32](./app/Services/InvoicePdfRenderer.php#L32)); the old test expected a legacy unhashed filename. `PhaseEightOutputIntegrationsTest::test_issued_invoice_can_be_downloaded_and_shared_without_blocking_for_email` ([line 30](./tests/Feature/PhaseEightOutputIntegrationsTest.php#L30)) now verifies the generated hash-named file contains the exact downloaded PDF bytes and that a second download reuses it. Commit: `6a345d0`. No storage or response contract was changed. |
| Duplicate-SKU test | **Resolved — invalid test request** | The failing test sent `sku`/`variants` fields to `POST /products`, whose current handler does not validate those fields. The test now verifies duplicate SKU rejection through the supported CSV import path, using the existing company-scoped unique rule at [CsvImportService.php:88](./app/Services/CsvImportService.php#L88). Regression: `PhaseTwoMasterDataTest::test_products_and_services_use_company_masters_and_import_rejects_duplicate_skus` ([line 124](./tests/Feature/PhaseTwoMasterDataTest.php#L124)). Commit: `2244693`. No endpoint or response shape was changed. |
| PROD-01 | **Fixed** | Create validation now requires `item_name` or `name`, while update requests retain partial-update behavior ([ProductController.php:282](./app/Http/Controllers/Api/V1/ProductController.php#L282)). Regression: `PhaseTwoMasterDataTest::test_product_creation_requires_a_name_but_partial_updates_remain_valid` ([line 203](./tests/Feature/PhaseTwoMasterDataTest.php#L203)). Commit: `090bd8a`. |
| PROD-02 | **Fixed** | Product updates now persist `unit_id` and `hsn_sac_code_id`; validation requires the unit to be active and both references to belong to the selected company ([ProductController.php:137](./app/Http/Controllers/Api/V1/ProductController.php#L137), [line 300](./app/Http/Controllers/Api/V1/ProductController.php#L300)). `hsn_sac_code_id` is nullable. Regression: `PhaseTwoMasterDataTest::test_product_update_persists_company_scoped_unit_and_hsn_ids` ([line 225](./tests/Feature/PhaseTwoMasterDataTest.php#L225)), including persisted-value and cross-company rejection assertions. Commit: `5b3742a`. This implements the recommended behavior rather than rejecting the fields; no response envelope or route changed. |

### Phase 2 live operations

For production, set:

```dotenv
APP_ENV=production
APP_DEBUG=false
ADMIN_SEED_PASSWORD="<unique high-entropy secret from the deployment secret manager>"
```

Check whether the old seeded account exists and whether it is forced to change its password:

```sql
SELECT id, email, must_change_password, failed_login_attempts, locked_until
FROM users
WHERE LOWER(email) = 'admin@gmail.com';
```

If it exists, store a new strong temporary value in `ADMIN_SEED_PASSWORD`, run `php artisan config:cache`, and use `php artisan tinker` to rotate it and revoke sessions:

```php
$user = App\Models\User::query()->where('email', 'admin@gmail.com')->firstOrFail();
$user->forceFill([
    'password' => config('app.admin_seed_password'),
    'must_change_password' => true,
    'failed_login_attempts' => 0,
    'locked_until' => null,
])->save();
$user->tokens()->delete();
```

Verify `must_change_password = 1` with the query above. Do not put the live secret in source control, command history, logs, or this report.

### Phase 2 end-of-phase checks

| Check | Result |
|---|---|
| Full `php artisan test` after approved follow-up | **PASS** — 69 tests, 1,027 assertions |
| Repository-wide `vendor/bin/pint --test` | **PASS** |
| `composer audit` | **PASS** — no security vulnerability advisories |
| `composer validate --no-check-publish` | Valid; warnings remain only for the existing exact constraints on `barryvdh/laravel-dompdf` and `openspout/openspout` |

**Approval gate:** Phase 2 commits and evidence are recorded above. No Phase 3 work has started. The approved product-validation follow-up is complete; the separate SKU uniqueness decision below remains pending.

## Approved docs-only follow-up — frontend API guide reconciliation

**Scope:** Documentation only. Updated [FRONTEND_API_GUIDE.md](./FRONTEND_API_GUIDE.md); no application code, migrations, tests, route registrations, or API response shapes were changed. `php artisan route:list --json` reports **155 Laravel routes total, 149 API routes**, including **132 company-scoped routes**, **9 authenticated non-company routes**, and **8 public routes** (4 without explicit route throttling and 4 with throttles). Company-scoped routes use `EnsureCompanyAccess` and `CompanyPermissionMiddleware:<permission>` in addition to Sanctum, token-lifetime, and password-change middleware. Routes use permission middleware rather than route-level role middleware. Route definitions are in [api.php:31](./routes/api.php#L31).

### Endpoint crosswalk

The table groups endpoints by controller/resource where the same route family shares validation and response behavior. Paths and middleware were compared with `php artisan route:list --json`; request rules and response behavior were checked against the controller methods. “Documented” indicates the guide was corrected or expanded in this follow-up.

| Endpoint | Guide says | Code does | Action |
|---|---|---|---|
| `GET /openapi.json`; `GET /gst/states`; `POST /gst/validate-gstin`; `POST /gst/fetch-details` | Public reference and GST helper endpoints | All are registered public routes. GST validation/fetch validate the GSTIN; fetch uses the configured provider service. | Confirmed; route access matrix now includes OpenAPI and all public GST endpoints. |
| `POST /auth/register`; `POST /auth/login` | Public register/login; password complexity and returned token/company data | Both are `throttle:6,1`; registration is additionally controlled by `AUTH_SELF_REGISTRATION_ENABLED` (defaults off in production), and login lockout applies uniformly. Registration/login validation and response are in [AuthController.php:25](./app/Http/Controllers/Api/V1/AuthController.php#L25) and [AuthController.php:97](./app/Http/Controllers/Api/V1/AuthController.php#L97). | Corrected production registration caveat and retained the implemented response description. |
| `GET /auth/me`; `POST /auth/logout`; `POST /auth/password/change`; `GET /auth/sessions`; `DELETE /auth/sessions`; `DELETE /auth/sessions/{tokenId}` | Authenticated token/session operations | Bearer routes also apply token-lifetime and password-change middleware; password change validates current password and confirmed complex password; session deletion is scoped to the signed-in user. See [AuthController.php:221](./app/Http/Controllers/Api/V1/AuthController.php#L221) and [AuthController.php:249](./app/Http/Controllers/Api/V1/AuthController.php#L249). | Added the omitted single-session delete path and explicit response behavior. |
| `POST /members/invitations`; `POST /auth/invitations/accept` | Previously described invitations only generally | Invitation creation is company-scoped with `members.manage`, validates `name`, `email`, and role, sends a 72-hour invitation, and returns 202. Acceptance is public with `throttle:6,1`; it validates a 64-character token and confirmed complex password, then returns 201 and requires password change. See [MemberController.php:73](./app/Http/Controllers/Api/V1/MemberController.php#L73) and [AuthController.php:137](./app/Http/Controllers/Api/V1/AuthController.php#L137). | Added both missing route contracts and validation/response summaries. |
| `GET /companies`; `POST /companies`; `GET /permissions` | Bearer-only company selection and global permission catalogue | These routes require Sanctum/token/password middleware but no selected-company context. Company creation validates legal name and optional profile, tax, currency, and banking fields; it returns 201 with a data envelope. See [CompanyController.php:17](./app/Http/Controllers/Api/V1/CompanyController.php#L17) and [CompanyController.php:24](./app/Http/Controllers/Api/V1/CompanyController.php#L24). | Confirmed and expanded the supported company fields in the guide. |
| `GET /company`; `PUT/PATCH /company`; seller-settings GET/PUT/PATCH | Company profile and seller configuration | Company profile writes validate supported profile, tax, currency, and banking fields and return `{data: ...}`. Seller-settings writes validate optional nullable string fields and URL for `powered_by_url`; path strings are not file uploads. See [CompanyController.php:65](./app/Http/Controllers/Api/V1/CompanyController.php#L65) and [CompanyController.php:120](./app/Http/Controllers/Api/V1/CompanyController.php#L120). | Added the exact seller-settings write fields and clarified upload behavior. |
| `GET /roles`; `GET /members`; member POST/PUT/DELETE; password reset | Company role catalogue and membership management | Roles/members are company-scoped; member add accepts existing user email and one of `admin`, `accountant`, `viewer`; invite is separate; role update returns the updated member; delete returns 204. See [MemberController.php:21](./app/Http/Controllers/Api/V1/MemberController.php#L21), [MemberController.php:35](./app/Http/Controllers/Api/V1/MemberController.php#L35), and [MemberController.php:170](./app/Http/Controllers/Api/V1/MemberController.php#L170). | Added the missing invitation path; other documented membership methods match. |
| `GET/POST/PUT/PATCH/DELETE /branches`; `/financial-years` resource | Foundation record forms and resource routes | Company-scoped CRUD; branch writes validate fields and normalize GSTIN; financial-year validation and overlap protections are implemented in the controller. See [BranchController.php:14](./app/Http/Controllers/Api/V1/BranchController.php#L14) and [FinancialYearController.php:117](./app/Http/Controllers/Api/V1/FinancialYearController.php#L117). | Confirmed; methods and stated fields match the current controller contract. |
| `/masters/{units,hsn-sac-codes,tax-rates}` list/create plus item GET/PUT/PATCH/DELETE | Master list and item operations | All list and item routes are registered with `master.view` for reads and `master.manage` for writes; validation is type-specific and company-scoped. See [MasterDataController.php:24](./app/Http/Controllers/Api/V1/MasterDataController.php#L24) and [MasterDataController.php:103](./app/Http/Controllers/Api/V1/MasterDataController.php#L103). | Expanded the route matrix to show item routes and permissions explicitly. |
| `GET /audit-logs` | Company audit history | Company-scoped and requires `audit.view`; returns paginated audit records. | Confirmed. |
| `GET/POST/PUT/PATCH/DELETE /parties` | Party list, detail, create/update, archive and nested address rules | Company-scoped; controller validates party fields and nested address data, returns paginator/detail envelopes, and archives on delete. See [PartyController.php:16](./app/Http/Controllers/Api/V1/PartyController.php#L16) and [PartyController.php:103](./app/Http/Controllers/Api/V1/PartyController.php#L103). | Confirmed; guide routes and field/response descriptions match. |
| `GET/POST/PUT/PATCH/DELETE /products` | Previous guide described user-supplied `type`, `sku`, and `variants`, SKU search, list SKU/count, and variant routes | `GET` filters `q` by name only and selects no SKU/count. Create validates `item_name`, `name`, description, company unit/HSN/SAC/tax IDs and `is_active`; it hardcodes service type and generates SKU. Product resource routes are registered at [api.php:97](./routes/api.php#L97); validation begins at [ProductController.php:276](./app/Http/Controllers/Api/V1/ProductController.php#L276). | Rewrote product docs; removed unsupported input fields and unregistered variant routes; documented the actual fields and response behavior. Separate code gaps are registered below. |
| `GET/POST/PUT/PATCH/DELETE /price-lists`; item GET/POST | Price-list fields, default behavior, item IDs and pagination | Routes are present; list/update and item upsert validate company-owned records and prices, return paginators/envelopes, and archive lists. See [PriceListController.php:19](./app/Http/Controllers/Api/V1/PriceListController.php#L19), [PriceListController.php:181](./app/Http/Controllers/Api/V1/PriceListController.php#L181), and [PriceListController.php:146](./app/Http/Controllers/Api/V1/PriceListController.php#L146). | Confirmed; item relation terminology in the guide now avoids implying a separate item-management route. |
| Accounts, account ledger, journals, trial balance, period locks, document mappings | Accounting screens and query parameters | Registered with read/write/report/period permissions. Controllers validate filters, dates, journal payloads, and mappings; journal create/update/post actions return data envelopes. See [AccountController.php:17](./app/Http/Controllers/Api/V1/AccountController.php#L17), [JournalEntryController.php:15](./app/Http/Controllers/Api/V1/JournalEntryController.php#L15), [AccountingReportController.php:15](./app/Http/Controllers/Api/V1/AccountingReportController.php#L15), and [AccountingPeriodController.php:29](./app/Http/Controllers/Api/V1/AccountingPeriodController.php#L29). | Confirmed; exact read/write permissions are now shown in the route matrix. |
| `GET /dashboard/summary` | Previous comparison text said no dashboard route or summaries existed | Route is registered with `accounting.report.view`; validates date filters and company-owned legal-entity ID and returns receivables, payables, cash position, collections, estimated GST liability, and pending approvals. See [api.php:59](./routes/api.php#L59) and [DashboardController.php:16](./app/Http/Controllers/Api/V1/DashboardController.php#L16). | Corrected the stale “not implemented” claim; clarified there is no reconciliation-exception endpoint. |
| `GET /approvals`; approve/reject POSTs | Previous text described approval permissions but claimed workflow endpoints were not implemented | All three routes are registered. List validates status and paginates; reject requires a reason up to 2,000 characters; approve/reject return `{data: ...}`. See [api.php:61](./routes/api.php#L61) and [ApprovalController.php:16](./app/Http/Controllers/Api/V1/ApprovalController.php#L16). | Added endpoints, permissions, validation, and pending-payment contract. |
| Payment methods; payment list/detail/receipts/payments/allocations/aging/reminders/Razorpay orders | Payment and method fields, idempotency, 202 approval, 201 posted payment, and aging/reminders | Routes are company-scoped with method-specific permissions. Request validation covers filters, amounts, dates, allocations, idempotency keys, and order fields; pending approval returns 202 and immediate posting returns 201. See [PaymentController.php:18](./app/Http/Controllers/Api/V1/PaymentController.php#L18), [PaymentController.php:143](./app/Http/Controllers/Api/V1/PaymentController.php#L143), and [PaymentController.php:190](./app/Http/Controllers/Api/V1/PaymentController.php#L190). | Confirmed; guide now includes `POST /payments/reminders` and permissions. |
| `POST /payments/razorpay/webhook` | Public signed webhook; duplicate capture replay is safe | Public `throttle:60,1`; signature is verified against raw body, capture is checked against order amount/currency, and duplicate capture events are handled idempotently. See [api.php:36](./routes/api.php#L36) and [RazorpayWebhookController.php:16](./app/Http/Controllers/Api/V1/RazorpayWebhookController.php#L16). | Confirmed. |
| Sales/purchase document resources; issue/convert/cancel | Document types, input fields, idempotency, response envelope and lifecycle | Registered resource and action routes are company-scoped with view/manage permissions; lifecycle handlers delegate to the trading-document service. The guide's Phase 2 payment approval note is consistent with the implemented 202 pending / 200 replay / 201 immediate-posting contract. | Confirmed route methods; retained documented payload/response contract and no route changes. |
| Sales/purchase PDF, email, share listing; sales WhatsApp share/resend | Authenticated output and delivery routes | Registered and company-scoped; reads use `output.view`, sends use `output.manage`. PDF endpoints return file responses, share listings are paginated, email actions queue delivery. | Confirmed; guide's blob handling and route permissions match. |
| Compliance reports, submissions, e-invoice/e-way-bill prepare | Date-filtered reports and provider-neutral local preparation | All report/submission routes use `compliance.view`; prepare routes use `compliance.manage`. Controllers validate date periods, submission filters, transport fields, and idempotency; prepare actions do not submit to a provider. See [ComplianceController.php:17](./app/Http/Controllers/Api/V1/ComplianceController.php#L17) and [ComplianceController.php:76](./app/Http/Controllers/Api/V1/ComplianceController.php#L76). | Confirmed. |
| CSV/XLSX imports/exports and Tally XML | File field, headers, returned import counts and bounded exports | Import routes validate uploaded file type/size before service validation; product import now checks trimmed, case-insensitive SKU uniqueness across both products and product variants, including duplicate rows in the file. Conflicts report row numbers and the transaction prevents partial imports. Exports stream files; Tally period is date-validated. See [DataExchangeController.php:119](./app/Http/Controllers/Api/V1/DataExchangeController.php#L119), [DataExchangeController.php:131](./app/Http/Controllers/Api/V1/DataExchangeController.php#L131), and [CsvImportService.php:71](./app/Services/CsvImportService.php#L71). | Confirmed; guide and SKU-01 now document application enforcement and its direct-SQL limitation. |

### Registered routes previously missing or incomplete in the guide

The earlier guide did not give usable endpoint contracts for these registered routes. This revision added them to the access matrix or the “Additional registered endpoint contracts” section:

- `POST /auth/invitations/accept`
- `DELETE /auth/sessions/{tokenId}`
- `POST /members/invitations`
- `GET/POST /legal-entities`; `GET/PUT/PATCH/DELETE /legal-entities/{legal_entity}`
- `GET /dashboard/summary`
- `GET /approvals`; `POST /approvals/{approval}/approve`; `POST /approvals/{approval}/reject`
- Master item operations: `GET /masters/units/{id}`, `GET /masters/hsn-sac-codes/{id}`, `GET /masters/tax-rates/{id}`; each also supports `PUT/PATCH` and `DELETE`.

The product controller contains variant methods, but `routes/api.php` registers only the product resource. `php artisan route:list` confirms `/products/{product}/variants` is not an API route; those unsupported route claims were removed from the guide.

### SKU and product validation findings

| ID | Severity | Finding and evidence | Status |
|---|---|---|---|
| SKU-01 | Medium | Separate `UNIQUE(company_id, sku)` indexes on products and product variants do not prohibit cross-table duplicates ([migration lines 61 and 77](./database/migrations/2026_10_31_060000_create_commerce_master_tables.php#L61)). API/import writes now share a trimmed, case-insensitive check against both tables inside a company-locked transaction ([CompanySkuAvailability.php:10](./app/Services/CompanySkuAvailability.php#L10)). CSV imports report row-numbered collisions across the file and both tables and roll back atomically ([CsvImportService.php:71](./app/Services/CsvImportService.php#L71)); product and variant controller writes use the same checker ([ProductController.php:17](./app/Http/Controllers/Api/V1/ProductController.php#L17)). Regressions: `PhaseTwoMasterDataTest::test_product_api_rejects_generated_sku_conflicting_with_a_variant` ([line 287](./tests/Feature/PhaseTwoMasterDataTest.php#L287)), `PhaseTwoMasterDataTest::test_product_import_rejects_variant_skus_atomically_and_allows_other_companies` ([line 322](./tests/Feature/PhaseTwoMasterDataTest.php#L322)), `PhaseTwoMasterDataTest::test_product_import_rejects_trimmed_case_insensitive_file_duplicates_without_partial_import` ([line 372](./tests/Feature/PhaseTwoMasterDataTest.php#L372)), and `ProductSkuConcurrencyTest::test_two_concurrent_import_requests_cannot_claim_the_same_company_sku` ([line 78](./tests/Feature/ProductSkuConcurrencyTest.php#L78)). Implementation commit: `ce2ef29`. **Direct SQL/database writes can still insert a cross-table duplicate** because there is no shared database key/registry; status is **Accepted risk / needs DB design**, not database-wide enforcement. |
| PROD-01 | Medium | Previously, create validation used `sometimes|required_without` for both name keys, so an empty payload passed. The validator now requires one name on create while allowing partial updates ([ProductController.php:282](./app/Http/Controllers/Api/V1/ProductController.php#L282)). Regression: `PhaseTwoMasterDataTest::test_product_creation_requires_a_name_but_partial_updates_remain_valid` ([line 203](./tests/Feature/PhaseTwoMasterDataTest.php#L203)); commit `090bd8a`. | **Fixed** |
| PROD-02 | Low | Previously, product update accepted but ignored `unit_id` and `hsn_sac_code_id`. Both now persist after company-scoped validation ([ProductController.php:137](./app/Http/Controllers/Api/V1/ProductController.php#L137), [line 300](./app/Http/Controllers/Api/V1/ProductController.php#L300)). Regression: `PhaseTwoMasterDataTest::test_product_update_persists_company_scoped_unit_and_hsn_ids` ([line 225](./tests/Feature/PhaseTwoMasterDataTest.php#L225)); commit `5b3742a`. | **Fixed** |

### Product-variant investigation and approved SKU enforcement

- **Decision:** the user approved keeping `product_variants` and adding cross-table application/import SKU enforcement. No table or route has been removed or added.
- **Active finance/catalog references:** the table is created at [2026_10_31_060000_create_commerce_master_tables.php:66](./database/migrations/2026_10_31_060000_create_commerce_master_tables.php#L66). `price_list_items.product_variant_id` has a restrictive foreign key at [line 101](./database/migrations/2026_10_31_060000_create_commerce_master_tables.php#L101); `trading_document_lines.product_variant_id` has one at [2026_10_31_080000_create_sales_purchase_tables.php:83](./database/migrations/2026_10_31_080000_create_sales_purchase_tables.php#L83). `TradingDocumentService` resolves active company variants when building finance document lines ([lines 476-496](./app/Services/TradingDocumentService.php#L476)) and uses those lines for document conversion/returns. `PriceListController` validates and uses company-scoped variant IDs ([lines 152-156](./app/Http/Controllers/Api/V1/PriceListController.php#L152)).
- **How variants are created; frontend guidance:** the standard product create handler automatically creates a default variant. Product CSV/XLSX import also creates a default variant for every imported product; its SKU is null and the imported SKU remains on the product row. There are no registered variant CRUD routes and no seeder creates variants. `ProductController` contains variant action methods, but they are not routable. The guide now explains this: the frontend should use the default variant ID returned with product detail/create for price-list entries and catalog-based document lines; it cannot manage variants through dedicated endpoints. No route or response shape changed.
- **SKU enforcement implementation:** [CompanySkuAvailability.php](./app/Services/CompanySkuAvailability.php) trims SKU inputs, compares lowercase/trimmed values in both tables, and offers a transaction boundary that locks the company row (`lockForUpdate`; a SQLite write lock is acquired explicitly). Product create, internal variant create/update methods, and CSV/XLSX product import all use this shared service. Import pre-validates row-local duplicate keys, then checks existing products and variants while holding the company lock before any writes. A collision reports the spreadsheet row and aborts the transaction, so no earlier rows remain inserted. No seeders currently create or change product or variant SKUs.
- **Tests and seeders:** product/variant and price-list behavior is exercised in [PhaseTwoMasterDataTest.php:285](./tests/Feature/PhaseTwoMasterDataTest.php#L285), [PhaseFourSalesPurchasesTest.php:176](./tests/Feature/PhaseFourSalesPurchasesTest.php#L176), [PhaseFivePaymentsTest.php:806](./tests/Feature/PhaseFivePaymentsTest.php#L806), [PhaseSevenComplianceTest.php:47](./tests/Feature/PhaseSevenComplianceTest.php#L47), and [PhaseEightOutputIntegrationsTest.php:262](./tests/Feature/PhaseEightOutputIntegrationsTest.php#L262). The stock-removal migration test also seeds a variant to prove rollback preserves document data ([StockRemovalMigrationTest.php:108](./tests/Feature/StockRemovalMigrationTest.php#L108)). No seeder usage was found. No finance test should be deleted or edited to remove variants; they are finance catalog dependencies.
- **Local database:** the ignored, untracked `database/database.sqlite` contains the `product_variants` table with **0 rows**. The database is not empty (the earlier read-only inventory found user, company, account, and audit-log rows), but counts cannot identify whether those records are real customer data or local/test data. `database/.gitignore:1` ignores `*.sqlite*`; `git ls-files --error-unmatch database/database.sqlite` confirms it is not tracked.
- **Database-level limitation and proposed design (not implemented):** direct SQL can bypass application checks and still duplicate a product SKU against a variant SKU. To enforce this at the database layer, consider a canonical `company_skus` registry keyed by normalized SKU with `UNIQUE(company_id, normalized_sku)`, and make product/variant SKU ownership reference the registry rather than independently storing unconstrained SKU values. This requires a reversible migration to normalize/backfill all existing SKUs, resolve existing cross-table and case/whitespace collisions before adding uniqueness, add registry foreign keys and indexes, update both models/controllers/import/export paths, and provide rollback mapping to restore current columns. Risks include migration failure on existing collisions, temporary write downtime/locking for large tables, preserving null SKU semantics, and additional joins. Keep this as a separately approved database-design task; no migration has been created or run.
- **Uniqueness verdict:** API/import writes now enforce company-wide SKU availability case-insensitively and after trimming. The separate per-table indexes remain, and arbitrary direct database writes remain an accepted risk pending registry-schema design.

### Follow-up checks

| Check | Result |
|---|---|
| Route inventory | **PASS** — `php artisan route:list --json`; 155 total routes, 149 API routes; route/middleware crosswalk recorded above and in the guide. |
| Product validation regression | **PASS** — missing create name returns 422; partial update still works. `PhaseTwoMasterDataTest::test_product_creation_requires_a_name_but_partial_updates_remain_valid` |
| Product update regression | **PASS** — unit/HSN IDs persist and foreign-company references return 422. `PhaseTwoMasterDataTest::test_product_update_persists_company_scoped_unit_and_hsn_ids` |
| Full `php artisan test` | **PASS** — 73 tests, 1,055 assertions |
| Repository-wide Pint | **PASS** — `vendor/bin/pint --test` |
| `composer audit` | **PASS** — no security vulnerability advisories found |
| Product-variant table | **Active schema; do not drop** — referenced by both price-list and trading-document line foreign keys; 0 rows in the ignored local SQLite file |
| Shared SKU check | **PASS for application/import write paths** — normalized case-insensitive check across both tables, company lock in transaction, row-numbered atomic CSV/XLSX errors, and concurrency regression |
| Direct SQL cross-table SKU uniqueness | **Accepted risk / needs DB design** — no shared database registry/FK exists; registry migration is proposed above but not implemented |
| Stale stock/inventory wording in guide | **PASS with one intentional history entry** — removed the obsolete document-flow paragraph. The new audit-phase change log retains only the necessary historical list of removed API fields, as requested. |
| Documentation diff | **PASS** — `git diff --check`; guide/report updated for the approved product-validation and SKU-enforcement behavior. Full code validation is recorded above (73 tests, Pint pass, Composer audit clean). |

**Phase 2 approval gate (historical):** The frontend guide reflects the current product and variant creation contract. PROD-01 and PROD-02 are fixed in separate commits. Approved SKU enforcement is complete and verified; the direct-database gap remains an accepted risk pending separate schema design. Full tests, Pint, and Composer audit pass. No other Phase 2 items remained unfinished when Phase 2 closed.

## Phase 3 — Finance integrity audit and approved remediation

**Boundary:** the read-only audit began at base commit `30b00c2` and included payment/allocation flows, journals/accounts, financial years and period locks, sales/purchase documents and returns, approvals, tax calculations, Razorpay, and both user-provided documents. After approval, FI-01 through FI-08 were fixed in separate commits; no Phase 3B work began. The two untracked user documents were not edited or committed. Evidence below describes this repository, not a live deployment.

### Ten required finance-integrity verdicts

| # | Check | Verdict | Evidence and limits |
|---|---|---|---|
| 1 | Money storage and representation | **PASS for persisted columns; FAIL for the strict float-free requirement** | The accounting, document, payment, and allocation amount columns are `DECIMAL(15,2)`; the Razorpay order amount is integer minor units ([accounting migration](./database/migrations/2026_10_31_070000_create_accounting_engine_tables.php#L57), [sales/purchase migration](./database/migrations/2026_10_31_080000_create_sales_purchase_tables.php#L64), [payment migration](./database/migrations/2026_10_31_090000_create_payment_tables.php#L39)). Models cast document and payment amounts to decimal strings ([TradingDocument.php](./app/Models/TradingDocument.php#L31), [Payment.php](./app/Models/Payment.php#L32)). Tally XML now formats decimal strings without float conversion (FI-06, fixed in `bda479d`; [DataExchangeController.php:214-222](./app/Http/Controllers/Api/V1/DataExchangeController.php#L214)). Report normalization still has float fallbacks ([AccountingReportController.php:97-101](./app/Http/Controllers/Api/V1/AccountingReportController.php#L97), [ComplianceService.php:352-356](./app/Services/ComplianceService.php#L352)); `AmountInWords` accepts/converts floats but currently has no call sites ([AmountInWords.php:7-10](./app/Services/AmountInWords.php#L7)). |
| 2 | One rounding policy | **PASS for core document calculations; remaining report/formatting float fallbacks noted** | Document line arithmetic uses integer minor units, explicit half-up integer rounding, and a bounded total ([TradingDocumentService.php:535-581](./app/Services/TradingDocumentService.php#L535)); tax totals also use integer amounts ([TradingDocumentService.php:583-646](./app/Services/TradingDocumentService.php#L583)). Regression coverage exercises a minor-unit boundary in `PhaseFourSalesPurchasesTest::test_line_amounts_round_half_up_at_minor_unit_boundaries` ([test](./tests/Feature/PhaseFourSalesPurchasesTest.php#L257)). Tally formatting was fixed under FI-06; report float fallbacks remain separate. |
| 3 | Multi-step financial writes and rollback | **PASS for local database mutations; CANNOT TELL for external-provider atomicity** | Document create/update/issue/cancel/delete, journal create/update/post/delete, payment create/allocation, approvals, and Razorpay webhook event capture run inside database transactions ([TradingDocumentService.php:62,145,240,402,418](./app/Services/TradingDocumentService.php#L62), [JournalEntryService.php:21,55,92,154](./app/Services/JournalEntryService.php#L21), [PaymentService.php:33,163](./app/Services/PaymentService.php#L33), [ApprovalWorkflowService.php:131,198](./app/Services/ApprovalWorkflowService.php#L131), [RazorpayWebhookService.php:27-32](./app/Services/RazorpayWebhookService.php#L27)). Razorpay order creation necessarily makes its HTTP call outside the local transaction; provider-side rollback/recovery cannot be established from repository evidence ([RazorpayOrderService.php:75-130](./app/Services/RazorpayOrderService.php#L75)). |
| 4 | Duplicate/concurrent payment, allocation, issue, post, cancel | **CANNOT TELL for simultaneous requests; sequential replay protection is covered** | Payment creation, advance allocation, document conversion/issue, journal posting, and webhook events use idempotency keys, unique constraints, or row locks. Sequential regressions verify replay behavior, including the FI-01 allocation key and FI-08 webhook event key ([PhaseFivePaymentsTest.php:368-420](./tests/Feature/PhaseFivePaymentsTest.php#L368), [PhaseFourSalesPurchasesTest.php:373-415](./tests/Feature/PhaseFourSalesPurchasesTest.php#L373), [PhaseThreeAccountingEngineTest.php:178-240](./tests/Feature/PhaseThreeAccountingEngineTest.php#L178), [PhaseFivePaymentsTest.php:803-947](./tests/Feature/PhaseFivePaymentsTest.php#L803)). They use SQLite `:memory:` and do not establish production row-lock concurrency semantics; FI-09 remains open. |
| 5 | Immutability, locked periods, closed years, backdating | **PASS for the reviewed mutation paths** | Posted journals and issued accounting documents are protected from edit/delete; draft journal/document creation, editing and deletion now check period locks and financial-year status, and non-accounting cancellations check both ([JournalEntryService.php:53-84,152-158](./app/Services/JournalEntryService.php#L53), [TradingDocumentService.php:145-229,400-423](./app/Services/TradingDocumentService.php#L145)). Regression tests cover locked/closed draft mutations, issue, and cancellation: `PhaseThreeAccountingEngineTest::test_draft_journals_cannot_be_created_edited_or_deleted_in_locked_or_closed_periods`, `PhaseFourSalesPurchasesTest::test_document_drafts_and_nonaccounting_cancellation_respect_locks_and_closed_years`. FI-04 commit: `e223e33`. |
| 6 | Double-entry, invoice math, allocation bounds, zero/negative abuse | **PASS in service/API paths reviewed** | Journal posting requires at least two lines, each line to have exactly one positive debit or credit, and totals to match in integer minor units ([JournalEntryService.php:108-128,186-223](./app/Services/JournalEntryService.php#L108)). Document quantities must be positive, prices nonnegative, and discounts/tax rates bounded; totals are recomputed from line snapshots ([TradingDocumentController.php:350-372](./app/Http/Controllers/Api/V1/TradingDocumentController.php#L350), [TradingDocumentService.php:535-646](./app/Services/TradingDocumentService.php#L535)). Allocations lock invoice rows and reject amounts exceeding invoice balance; payment creation rejects allocations above the payment, and advance allocation rejects amounts above unallocated balance ([PaymentService.php:84-88,418-460](./app/Services/PaymentService.php#L84)). Tests cover balanced journals, tax arithmetic, and partial allocations ([PhaseThreeAccountingEngineTest.php:80-169](./tests/Feature/PhaseThreeAccountingEngineTest.php#L80), [PhaseFourSalesPurchasesTest.php:101-170](./tests/Feature/PhaseFourSalesPurchasesTest.php#L101), [PhaseFivePaymentsTest.php:291-370](./tests/Feature/PhaseFivePaymentsTest.php#L291)). Fully discounted zero-total invoices are explicitly supported and issue without an empty journal ([PhaseFourSalesPurchasesTest.php:80-99](./tests/Feature/PhaseFourSalesPurchasesTest.php#L80)); this is not a zero-payment allowance. |
| 7 | Audit trail content and immutability | **PASS for financial before/after snapshots; CANNOT TELL for production database protection** | The logger records actor, subject, event, time and a keyed hash chain ([AuditLogger.php:19-54](./app/Services/AuditLogger.php#L19)). FI-05 added financial before/after snapshots for document/journal lines, payments/allocations, and financial-year changes ([TradingDocumentService.php](./app/Services/TradingDocumentService.php#L205), [JournalEntryService.php](./app/Services/JournalEntryService.php#L41), [PaymentService.php](./app/Services/PaymentService.php#L145), [FinancialYearController.php](./app/Http/Controllers/Api/V1/FinancialYearController.php#L91)); tests cover representative snapshots in `PhaseFourSalesPurchasesTest::test_document_update_audit_contains_old_and_new_line_values` and `PhaseThreeAccountingEngineTest::test_journal_and_financial_year_audits_preserve_before_and_after_values`. Database triggers block update/delete on SQLite and MySQL ([audit-chain migration](./database/migrations/2026_11_13_000001_add_auth_security_and_audit_chain.php#L53)); production database engine and live chain verification remain unknown. FI-05 commit: `812af6a`. |
| 8 | Self-approval, approval bypass, rejection reversal | **PASS under the approved owner-controlled policy** | Self-approval is off by default and only an owner can change the company setting; enabling it is audited and permits the configured owner/admin self-approval exception ([ApprovalWorkflowService.php:23](./app/Services/ApprovalWorkflowService.php#L23), [CompanyController.php:66-108](./app/Http/Controllers/Api/V1/CompanyController.php#L66)). The standalone journal-post route now creates a pending approval and does not post until a separate approver decides ([JournalEntryController.php:85-101](./app/Http/Controllers/Api/V1/JournalEntryController.php#L85)); the regression proves replay, draft immutability, and unchanged ledger while pending, then approval/rejection behavior (`PhaseThreeAccountingEngineTest::test_journal_post_waits_for_approval_posts_once_and_rejection_leaves_ledger_unchanged`). FI-03 commit: `b419d50`; FI-10 commit: `ddacc9b`. |
| 9 | Razorpay signature, replay, amount/currency, failure/partial behavior | **PASS for the implemented event policy; CANNOT TELL for live provider delivery** | Raw-body HMAC verification and required provider event ID are enforced at [RazorpayWebhookController.php:20](./app/Http/Controllers/Api/V1/RazorpayWebhookController.php#L20); event/payment idempotency, transaction-locked posting and anomaly handling are in [RazorpayWebhookService.php:27](./app/Services/RazorpayWebhookService.php#L27). Failed and authorized events are stored without posting; duplicate failures do not increase the counter; partial/over/currency anomalies and late captures are persisted as `needs_review` and warning-logged ([RazorpayWebhookService.php:63-75,161-174](./app/Services/RazorpayWebhookService.php#L63)). Regressions: `PhaseFivePaymentsTest::test_partial_over_and_currency_mismatch_capture_events_need_review_and_later_full_capture_posts_once`, `test_failed_authorized_and_late_failed_events_are_idempotent_without_reversing_capture`, `test_expired_order_capture_is_recorded_for_review_without_ledger_posting`, and `test_capture_after_cancelled_order_is_recorded_for_review_without_posting`. FI-08 commits: `21e260f`, `d8d380a`. No review-list API route was added. |
| 10 | Reconciliation and document numbering | **PASS for reconciliation coverage; PASS for number uniqueness/transactional allocation; policy CANNOT TELL** | `finance:reconcile {companyId} {financialYearId}` compares posted journals, document totals, payments, and allocations and reports drift ([FinanceReconciliationService.php:1](./app/Services/FinanceReconciliationService.php#L1), [routes/console.php:101](./routes/console.php#L101)). `PhaseThreeAccountingEngineTest::test_finance_reconciliation_command_detects_journal_line_drift` and `PhaseFivePaymentsTest::test_receipts_payments_and_advance_allocations_post_balanced_journals` verify injected drift is detected. Number sequences remain unique by company/year/type and allocated transactionally; cancelled-number statutory policy remains undocumented. FI-07 commit: `663cef7`. |

### Phase 3 findings register

| ID | Severity | Status | Finding and recommended action | Evidence |
|---|---|---|---|---|
| FI-01 | High | Fixed | Advance allocation now requires an idempotency key and stores the request hash/result; a same-body replay returns the original response, while a changed body conflicts. Commit: `604f40e`. Regression: `PhaseFivePaymentsTest::test_receipts_payments_and_advance_allocations_post_balanced_journals`. | [PaymentController.php:71-92](./app/Http/Controllers/Api/V1/PaymentController.php#L71); [PaymentService.php:157-230](./app/Services/PaymentService.php#L157); [PhaseFivePaymentsTest.php:378-420](./tests/Feature/PhaseFivePaymentsTest.php#L378). |
| FI-02 | High | Fixed | Razorpay receipts use the open financial year containing the UTC provider capture date, while remaining allocated to the original invoice. No route or response shape changed. Commit: `df5d6c2`. Regression: `PhaseFivePaymentsTest::test_gateway_capture_is_signature_verified_idempotent_and_reminders_are_queued_once`. | [PaymentService.php:276-313](./app/Services/PaymentService.php#L276); [PhaseFivePaymentsTest.php:695-800](./tests/Feature/PhaseFivePaymentsTest.php#L695). |
| FI-03 | Medium | Accepted policy (implemented) | Owner-controlled self-approval is the approved finance policy: it is disabled by default, only the owner can change the company setting, and any self-approval is audited. Commit: `b419d50`. Regression: `PhaseFourSalesPurchasesTest::test_owner_document_issue_requires_approval_and_self_approval_is_audited_when_enabled` and `test_company_admin_cannot_change_self_approval_setting_but_can_self_approve_when_owner_enables_it`. | [ApprovalWorkflowService.php:14-27](./app/Services/ApprovalWorkflowService.php#L14); [PhaseFourSalesPurchasesTest.php:23-95](./tests/Feature/PhaseFourSalesPurchasesTest.php#L23). |
| FI-04 | Medium | Fixed | Draft journal/document mutations and non-accounting cancellations now respect locked periods and closed financial years. Commit: `e223e33`. Regressions: `PhaseThreeAccountingEngineTest::test_draft_journals_cannot_be_created_edited_or_deleted_in_locked_or_closed_periods`; `PhaseFourSalesPurchasesTest::test_document_drafts_and_nonaccounting_cancellation_respect_locks_and_closed_years`. | [JournalEntryService.php:53-84,152-158](./app/Services/JournalEntryService.php#L53); [TradingDocumentService.php:145-229,400-423](./app/Services/TradingDocumentService.php#L145). |
| FI-05 | Medium | Fixed | Financial audit entries now capture before/after document and journal lines, payment allocations, and financial-year changes. Commit: `812af6a`. Regressions: `PhaseFourSalesPurchasesTest::test_document_update_audit_contains_old_and_new_line_values`; `PhaseThreeAccountingEngineTest::test_journal_and_financial_year_audits_preserve_before_and_after_values`. | [TradingDocumentService.php:205-229](./app/Services/TradingDocumentService.php#L205); [JournalEntryService.php:41-84](./app/Services/JournalEntryService.php#L41); [PaymentService.php:145-151,228-233](./app/Services/PaymentService.php#L145). |
| FI-06 | Medium | Fixed for Tally XML export | Tally journal debit/credit values are formatted from decimal strings rather than converted to floats. Other float fallbacks noted in report row 1 remain separate findings. Commit: `bda479d`. Regression: `PhaseEightOutputIntegrationsTest::test_tally_voucher_xml_formats_maximum_decimal_amount_without_float_conversion`. | [DataExchangeController.php:214-222](./app/Http/Controllers/Api/V1/DataExchangeController.php#L214); [PhaseEightOutputIntegrationsTest.php:204-239](./tests/Feature/PhaseEightOutputIntegrationsTest.php#L204). |
| FI-07 | Medium | Fixed | Added read-only `finance:reconcile {companyId} {financialYearId}` to compare journals, documents, payments, and allocations and report drift. Commit: `663cef7`. Regressions: `PhaseThreeAccountingEngineTest::test_finance_reconciliation_command_detects_journal_line_drift`; `PhaseFivePaymentsTest::test_receipts_payments_and_advance_allocations_post_balanced_journals`. | [FinanceReconciliationService.php:1](./app/Services/FinanceReconciliationService.php#L1); [routes/console.php:101](./routes/console.php#L101); [PhaseFivePaymentsTest.php:468-483](./tests/Feature/PhaseFivePaymentsTest.php#L468). |
| FI-08 | Medium | Fixed | Failed/authorized events are stored idempotently; partial/over/currency anomalies and late captures are persisted for review and warning-logged without posting. Captures after expiry/cancellation and locked/missing financial periods are also acknowledged with 2xx and not posted. Checkout orders expire after configurable 1440-minute default via the scheduled expiry command. Implementation commit: `21e260f`; cancelled-order regression follow-up: `d8d380a`. Regressions: `PhaseFivePaymentsTest::test_partial_over_and_currency_mismatch_capture_events_need_review_and_later_full_capture_posts_once`, `test_failed_authorized_and_late_failed_events_are_idempotent_without_reversing_capture`, `test_expired_order_capture_is_recorded_for_review_without_ledger_posting`, and `test_capture_after_cancelled_order_is_recorded_for_review_without_posting`. | [RazorpayWebhookController.php:20](./app/Http/Controllers/Api/V1/RazorpayWebhookController.php#L20); [RazorpayWebhookService.php:27](./app/Services/RazorpayWebhookService.php#L27); [RazorpayOrderExpiryService.php:12](./app/Services/RazorpayOrderExpiryService.php#L12); [routes/console.php:122-129](./routes/console.php#L122); [PhaseFivePaymentsTest.php:804,884,959,991](./tests/Feature/PhaseFivePaymentsTest.php#L804). |
| FI-09 | Low | Cannot tell | Sequential duplicate tests and row-lock code do not prove simultaneous behavior under a production database. SQLite in-memory tests cannot provide that evidence. Run the duplicate-request suite against the deployed MySQL/PostgreSQL engine with concurrent workers before claiming concurrency safety. | Existing tests remain sequential: [PhaseFivePaymentsTest.php:368-420,803-985](./tests/Feature/PhaseFivePaymentsTest.php#L368); [PhaseThreeAccountingEngineTest.php:178-240](./tests/Feature/PhaseThreeAccountingEngineTest.php#L178). |
| FI-10 | High | Fixed | Standalone journal posting now creates/reuses a pending `journal.post` approval when approvals are enabled; pending drafts cannot be edited or deleted, and the approval workflow posts only after decision. Commit: `ddacc9b`. Regression: `PhaseThreeAccountingEngineTest::test_journal_post_waits_for_approval_posts_once_and_rejection_leaves_ledger_unchanged`. | [JournalEntryController.php:81-86](./app/Http/Controllers/Api/V1/JournalEntryController.php#L81); [JournalEntryService.php:90-128](./app/Services/JournalEntryService.php#L90); [PhaseThreeAccountingEngineTest.php:178-240](./tests/Feature/PhaseThreeAccountingEngineTest.php#L178). |

#### Former High findings: current remediation snippets

There are no unresolved High findings in FI-01 through FI-10. These current snippets show the approved fixes for the initially High findings.

```php
$existingRequest = PaymentAllocationRequest::query()
    ->where('company_id', $company->id)
    ->where('payment_id', $paymentId)
    ->where('idempotency_key', $idempotencyKey)
    ->lockForUpdate()
    ->first();

if ($existingRequest) {
    if (! hash_equals($existingRequest->request_hash, $requestHash)) {
        abort(409, 'This Idempotency-Key was already used with a different allocation request.');
    }
    if (! is_array($existingRequest->result_payload)) {
        throw new LogicException('The allocation idempotency record is missing its result.');
    }

    return $existingRequest->result_payload;
}
```

FI-01 now persists the response with the request hash and a unique key; regression `PhaseFivePaymentsTest::test_receipts_payments_and_advance_allocations_post_balanced_journals` proves replay and changed-body conflict.

**FI-02 — capture receipt financial year**

```php
$financialYear = FinancialYear::query()
    ->where('company_id', $company->id)
    ->where('status', 'open')
    ->whereDate('start_date', '<=', $paymentDate)
    ->whereDate('end_date', '>=', $paymentDate)
    ->lockForUpdate()
    ->first();
```

The receipt posts to this year and remains allocated to the older invoice. FI-08 now records an anomaly for review and acknowledges it with 2xx if the capture year is missing or locked. No route or JSON envelope changed.

**FI-10 — standalone journal post requires approval**

```php
if (config('auth.approval_required')) {
    $approval = $workflow->requestJournalPost($request, $company, $journal);

    return response()->json([
        'data' => $this->journalDetail($company->id, $journal),
        'approval' => $approval,
    ], 202);
}
```

When approval is required, the draft remains unposted until approval; the response contract was approved. Regression: `PhaseThreeAccountingEngineTest::test_journal_post_waits_for_approval_posts_once_and_rejection_leaves_ledger_unchanged`.

### Findings from the two untracked frontend documents

The documents were read but remain unmodified. “Cannot tell” means repository evidence cannot establish the frontend or live-environment claim; it is not a statement that the claim is false.

| ID | Source | Gap/discrepancy summarized | Status and backend evidence |
|---|---|---|---|
| DOC-01 | [backend-gaps.md:7-8](./backend-gaps.md#L7) | MFA is deferred; `/auth/me`’s `mfa_enabled` field must not be interpreted as enforcement. | **Confirmed gap** per the supplied document; no MFA enrollment/challenge routes are present. A deployment’s separate identity provider is **Cannot tell**. |
| DOC-02 | [backend-gaps.md:9-11](./backend-gaps.md#L9) | Live smoke records token/last-login field shapes, logout returning 401, and a positive company-scoped request; it says cross-company rejection/live switching were unverified. | Historic live results are **Cannot tell**. The “unverified” statement is stale for this repository: `PhaseOneFoundationTest::test_company_scoped_tokens_cannot_switch_company_but_scoped_and_wildcard_tokens_work` covers selected-company rejection and valid scoped/wildcard tokens ([test](./tests/Feature/PhaseOneFoundationTest.php#L356)). |
| DOC-03 | [backend-gaps.md:12](./backend-gaps.md#L12) | Frontend token refresh and self-service password reset are absent. | **Confirmed backend gap** for refresh and self-service reset; only password change and member-admin temporary reset routes exist ([routes/api.php:52,81](./routes/api.php#L52)). Whether the frontend will implement an alternate flow is **Cannot tell**. |
| DOC-04 | [backend-gaps.md:16-25](./backend-gaps.md#L16) | Prototype screens use sample data; sessionStorage is described as reducing local persistence; frontend permissions fail closed; cross-company semantics still need a negative check. | Frontend behavior/storage claims are **Cannot tell** because frontend source is not part of this backend audit. Backend negative company-switch behavior is covered by DOC-02’s regression test. |
| DOC-05 | [backend-gaps.md:29-35](./backend-gaps.md#L29) | Posted receipts are read-only; receipt PDF/email, refunds and write-offs are absent; payment-by-invoice is not a dedicated frontend source; payment methods/deposit-account setup may be missing in deployed environments. | Read-only payment routes are consistent with code. No receipt-specific PDF/email/refund/write-off route appears in the payment route list; sales/purchase document PDF/email routes are separate. The guide’s claim that vendor payments, reminders and Razorpay are absent is **false for this branch**: `/payments/payments`, `/payments/reminders` and Razorpay routes exist and have tests ([PaymentController route methods](./app/Http/Controllers/Api/V1/PaymentController.php#L18), [payment tests](./tests/Feature/PhaseFivePaymentsTest.php#L205)). Deployed migration/config state is **Cannot tell**. |
| DOC-06 | [backend-gaps.md:39-61](./backend-gaps.md#L39) | Dashboard/executive fixtures are said to be prototypes; only a partial summary API exists and no reconciliation-exception endpoint exists. | Frontend fixture state is **Cannot tell**. Backend partial summary is confirmed: `GET /dashboard/summary` returns receivables, payables, cash, collections, estimated GST and pending approvals ([routes/api.php:59](./routes/api.php#L59), [DashboardController.php:19-117](./app/Http/Controllers/Api/V1/DashboardController.php#L19)). FI-07 added a source-to-ledger reconciliation command; no reconciliation-exception API route exists. |
| DOC-07 | [backend-gaps.md:63-95](./backend-gaps.md#L63) | Missing dashboard data includes comparison periods, billed sales, draft invoices, aging buckets, cash-flow intervals, attention/activity items, customer rankings, compliance obligations, generated time and explicit company/currency/timezone metadata. | **Confirmed API feature gap** versus the proposed dashboard contract; do not infer unavailable values from fixtures. This is a future dashboard feature, distinct from the existing partial summary. |
| DOC-08 | [backend-gaps.md:97-103](./backend-gaps.md#L97) | The finance/product owner confirmed the report date/period rules, sales/discount basis, receipt-date collections, separate advances/credits, payment-method cash accounts, estimate-only GST, equal-length comparisons, trend bucketing, and company timezone rules on 2026-11-27. | **Definitions mostly confirmed; implementation blockers remain.** See the dashboard approval gate below for aging parity, round-off, tax labels, and transfer classification. |
| DOC-09 | [backend-gaps.md:105-114](./backend-gaps.md#L105) | Proposed dashboard acceptance criteria cover company scope, report permission, server-side bounded aggregates, tenant-aware caching, date/year/timezone validation, tests and API-guide updates. | **Implementation not started.** The owner separately directed that no migration/API code run until the exact response and timezone migration are reviewed and approved. |
| DOC-10 | [FRONTEND_API_GUIDE_by_frontend_dev.md:529-563](./FRONTEND_API_GUIDE_by_frontend_dev.md#L529) | Guide documents `type`, SKU, and `variants` as product-create fields, includes SKU search/list fields, and documents variant CRUD routes. | **Stale guide**: create validation accepts `item_name`/`name`, description, company-scoped unit/HSN/tax IDs and `is_active`; `type` is set to `service` and SKU generated internally; a default variant is created, but variant CRUD routes are absent ([ProductController.php:67-86,297-328](./app/Http/Controllers/Api/V1/ProductController.php#L67)). `type` remains an output/filter field. Keep Products and price lists; follow the current [ProductController validation](./app/Http/Controllers/Api/V1/ProductController.php#L297) and [Phase 2 guide reconciliation](./AUDIT_REPORT.md#L818). |
| DOC-11 | [FRONTEND_API_GUIDE_by_frontend_dev.md:594-626,722-724,898-965,1056-1060,1093,1118,1127](./FRONTEND_API_GUIDE_by_frontend_dev.md#L594) | Guide retains warehouse/opening-stock, inventory/batch/serial/reorder endpoints, stock side effects, `tracking_mode` import fields, warehouse sales flow, and a Phase 6 inventory Postman collection reference. | **Stale after approved Phase 1 removal**. Current route inventory has no warehouse/inventory routes; the user-provided guide was intentionally not edited. Its catalog/price-list and HSN/SAC content remains relevant, but all stock instructions and API references must be removed before frontend use. |
| DOC-12 | [FRONTEND_API_GUIDE_by_frontend_dev.md:848](./FRONTEND_API_GUIDE_by_frontend_dev.md#L848) | Payment numbers are described as gapless. | **Partly supported**: transactions/locks and the numbering test show failed writes do not consume a sequence. Policy for voided/cancelled issued numbers is **Cannot tell / undocumented**; do not promise statutory gaplessness without that decision. |
| DOC-13 | [FRONTEND_API_GUIDE_by_frontend_dev.md:1025,1125](./FRONTEND_API_GUIDE_by_frontend_dev.md#L1025) | Guide says frontend should own PDF layout and not wait for Laravel PDF, while also acknowledging compatibility endpoints. | **Needs frontend contract decision**: authenticated issued-document PDF routes are implemented and covered by output integration tests; a frontend-generated layout is a separate choice. |
| DOC-14 | [FRONTEND_API_GUIDE_by_frontend_dev.md:1156](./FRONTEND_API_GUIDE_by_frontend_dev.md#L1156) | Admin lockout exemption is documented. | **Stale/false**: Phase 2 removed the exemption; [AuthController.php:437](./app/Http/Controllers/Api/V1/AuthController.php#L437) applies lockout uniformly and `AuthSecurityTest::test_admin_account_is_locked_after_configured_failed_attempts` covers it ([test](./tests/Feature/AuthSecurityTest.php#L134)). |
| DOC-15 | [FRONTEND_API_GUIDE_by_frontend_dev.md:1164-1176](./FRONTEND_API_GUIDE_by_frontend_dev.md#L1164) | Guide says backend maker-checker/status support is absent, says no legal-entity layer exists, and says no dashboard aggregate route exists. | **Partly stale**: approval workflows and separate `approval_status` exist ([ApprovalWorkflowService.php:131-239](./app/Services/ApprovalWorkflowService.php#L131)); `legal_entities` table/controller exist ([migration](./database/migrations/2026_11_13_000004_create_legal_entities.php#L12), [LegalEntityController.php:31-92](./app/Http/Controllers/Api/V1/LegalEntityController.php#L31)); `/dashboard/summary` exists. The frontend UI status is **Cannot tell**; no reconciliation endpoint remains a true gap. |
| DOC-16 | [FRONTEND_API_GUIDE_by_frontend_dev.md:1160,1164-1176](./FRONTEND_API_GUIDE_by_frontend_dev.md#L1160) | Registration/bootstrap, stable error-body codes, OpenAPI synchronization, MFA, audit-chain verification/retention, SPA headers/CSP, TLS, CORS and deployment behavior are listed as unresolved. | **Mixed**: MFA and self-service reset are backend gaps; registration/bootstrap policy, live headers/TLS/CORS, frontend UI behavior, deployment database/retention, and OpenAPI build synchronization are **Cannot tell** from this repository alone. Phase 2 does provide `APP_DEBUG=false` production boot protection and request IDs; the supplied guide should be rechecked against current code before handoff. |
| DOC-17 | [FRONTEND_API_GUIDE_by_frontend_dev.md:896](./FRONTEND_API_GUIDE_by_frontend_dev.md#L896) | Razorpay documentation says captured payments are assigned to a currently open year and unlocked date. | FI-02 now implements that year-selection behavior and `FRONTEND_API_GUIDE.md` documents it. The user-provided guide remains untracked and unmodified; its wording about locked/missing years must be updated before frontend use because FI-08 now records such captures for review and acknowledges them with 2xx rather than returning 409. |
| DOC-18 | [FRONTEND_API_GUIDE.md:1135-1215](./FRONTEND_API_GUIDE.md#L1135) | Owner-approved finance and authorization rules now have a proposed wire contract with explicit availability, permissions, filters, and examples. | **Proposal only; awaiting final approval.** Nullable aliases were approved; remaining blockers are documented below. No implementation or migration has been run. |

### Remediation roadmap and remaining approval items

1. **Completed in approved Phase 3 commits:** FI-01 through FI-08; see the findings register for commit and regression-test evidence.
2. **Remaining:** FI-09 needs concurrent integration testing against the production MySQL/PostgreSQL engine; SQLite `:memory:` cannot prove row-lock semantics.
3. **Proposed, not implemented:** add company-scoped `GET /payments/razorpay/reconciliation-items`, protected by `payment.view`, with pagination and review reason/amount/currency/timestamps. No API route currently exposes these records. Wait for approval before adding this route or any review/resolve action.
4. **Later:** remove remaining report normalization float fallbacks; settle the statutory numbering policy for cancelled/void numbers; update the untracked frontend developer guide only with its owner's approval.

### Things currently done well

- Journal posting validates at least two positive one-sided lines and exact integer-minor-unit debit/credit balance ([JournalEntryService.php:108-128,186-223](./app/Services/JournalEntryService.php#L108)).
- Core invoice math uses bounded integer minor units and line/tax rounding tests ([TradingDocumentService.php:535-646](./app/Services/TradingDocumentService.php#L535), [PhaseFourSalesPurchasesTest.php:257-281](./tests/Feature/PhaseFourSalesPurchasesTest.php#L257)).
- Payment creation and webhook capture lock relevant rows and use database idempotency/unique constraints ([PaymentService.php:33-53](./app/Services/PaymentService.php#L33), [payment migration](./database/migrations/2026_10_31_090000_create_payment_tables.php#L49), [RazorpayWebhookController.php:71-88](./app/Http/Controllers/Api/V1/RazorpayWebhookController.php#L71)).
- Posted journals and nonzero issued accounting documents cannot be edited or deleted through the reviewed routes; accounting corrections use return/credit/debit-note flows ([JournalEntryService.php:286](./app/Services/JournalEntryService.php#L286), [TradingDocumentService.php:400-413](./app/Services/TradingDocumentService.php#L400)).
- Audit writes are inside the financial transaction and SQLite/MySQL triggers reject audit-row updates/deletes ([AuditLogger.php:19-54](./app/Services/AuditLogger.php#L19), [audit-chain migration](./database/migrations/2026_11_13_000001_add_auth_security_and_audit_chain.php#L53)).

### Phase 3 validation and approval gate

All approved FI-01 through FI-08 fixes have regression coverage. The configured test database was verified as SQLite `:memory:` with empty `DB_URL` before each `php artisan test` invocation; no persistent database was migrated. The full suite has one unrelated stock-removal migration test failure (details below), while the focused FI-08 regressions pass. FI-09 remains unverified for true concurrent behavior. Stop for approval here; do not begin Phase 3B.

| Check | Result |
|---|---|
| Branch / source state | **PASS** — `audit-phase-3`; FI-08 implementation `21e260f` plus cancellation-test follow-up `d8d380a`; both user-provided documents remain untracked and untouched. |
| Focused Razorpay tests | **PASS** — 4 tests, 122 assertions for partial/over/currency review, failures/authorization, expiry, and original capture; a follow-up cancellation regression also passed (4 tests, 107 assertions). |
| Full `php artisan test` | **FAIL (unrelated stock migration test; baseline timing cannot be established)** — 87 passed, 1 failed, 1,323 assertions. `StockRemovalMigrationTest::test_stock_archive_and_rollback_preserve_data_and_legacy_warehouse_backfill` rolls back only the latest migration, then expects the older warehouse migration to have been rolled back; the stock-archive migration remains applied, so `warehouses` is absent. No stock code/test was changed in Phase 3. |
| `vendor\bin\pint --test` | **PASS** — repository-wide Pint check; no formatting changes required. |
| `composer audit` | **PASS** — no security vulnerability advisories found. |
| `git diff --check` | **PASS** — no whitespace errors. |
| API changes | **No route or JSON envelope changes.** `X-Razorpay-Event-Id` is now required for supported webhook events. Partial/over/currency/expiry/cancellation/period anomalies are acknowledged with HTTP 200 and `{"received":true}` while persisting review records; failed/authorized events keep `{"received":true,"ignored":true}`. |

Phase 3 remediation is complete through FI-08 and awaits approval to close or address the remaining items. FI-09 concurrency and the proposed review-list API remain unimplemented; Phase 3B has not started.

## Dashboard/executive summary — historical pre-implementation approval gate (2026-11-27)

**Status: documentation proposal only. No application code, test, migration, or database operation was run for this request.** The updated API guide contains the exact existing empty-response example, a proposed owner response, reason codes, permissions, filters, and frontend handling notes.

### Verified backend baseline

- `GET /dashboard/summary` is company-scoped by `EnsureCompanyAccess`, which verifies that the authenticated user belongs to the `X-Company-ID` company. `CompanyPermissionMiddleware` additionally checks the company-scoped token ability and the existing `accounting.report.view` permission.
- Existing top-level response keys are `as_of_date`, `period`, `legal_entity_id`, `receivables`, `payables`, `cash_position`, `collections`, `estimated_gst_liability`, and `pending_approvals`.
- Outstanding invoices are issued sales/purchase invoices, less allocations attached to posted journals through `as_of_date`; missing due dates use document date. Payment allocation currently targets invoices only.
- Current receipt/payment sums use posted payment rows and `payment_date`. Current cash-position account selection comes from posted payments. Current GST estimate is issued sales/purchase invoice tax totals through `as_of_date`, output minus input; it is not a filing calculation.
- The source schema contains no compliance-obligation due dates/owners, no attention-item feed, and no reconciliation-exception endpoint. Existing `compliance_submissions` rows are provider-neutral payloads with `prepared_not_submitted` status. `FinanceReconciliationService` checks ledger integrity; it is not a bank-reconciliation exception feed.
- `companies` has currency but no timezone. `legal_entities` has currency. `TradingDocument` and `Payment` have no per-record currency field. `config/app.php` sets Laravel's application timezone to UTC; `config/database.php` does not explicitly set a MySQL session timezone, so UTC application time generation is not proof of a universal UTC database storage/session convention.

### Proposed contract and compatibility impact

The proposed canonical `metrics` map uses the owner-approved `{value, available}` / `{value:null, available:false, reason}` wrapper for every metric. Existing top-level names remain as compatibility aliases for authorized users. When authorization denies an existing metric, its alias must become `null`; therefore the following existing values become nullable and existing clients must handle that case:

| Existing field | Current value type | Proposed unauthorized value | Additional semantic/filter change |
|---|---|---|---|
| `receivables.outstanding_amount`, `receivables.overdue_amount` | decimal strings | `null` | Credit-note allocation source is absent |
| `receivables.invoice_count` | integer | `null` | Same permission-gated metric |
| `payables.outstanding_amount`, `payables.overdue_amount` | decimal strings | `null` | Permission-gated |
| `payables.invoice_count` | integer | `null` | Permission-gated |
| `cash_position` | decimal string | `null` | Basis changes to payment-method-linked accounts and posted journal lines |
| `collections.receipts`, `collections.payments` | decimal strings | `null` | Legacy alias retained; canonical collections KPI is posted receipts |
| `estimated_gst_liability` | decimal string | `null` | Label retained; estimate only; needs `compliance.view`, `sales.view`, `purchase.view` |
| `pending_approvals` | integer | `null` | Needs `approval.view` |
| `as_of_date` default | server/app UTC date | — | “Today” changes to company-local date |

For permitted callers, the existing field names/shapes remain, with the explicitly approved cash-position calculation basis change. A new `metrics` object is additive. `meta` and new filters are additive. The owner approved nullable legacy aliases on 2026-11-27; the remaining contract conflicts below still block coding.

### Initial decisions list (superseded by owner's answers below)

1. **Approve or revise the proposed response shape.** It preserves legacy aliases for permitted callers, adds canonical wrappers, and uses `null` in existing aliases for denied fields. Without that nullable behavior, old aliases would leak financial values to a caller lacking the widget permission.
2. **Credit-note allocation:** current allocation service accepts issued invoices only. `source_document_id` links a return/credit note to its source invoice but is not an allocation record. Confirm whether linked source documents count as applied credit or whether credit notes remain separate customer credit until a future allocation feature exists.
3. **Billed-sales amount:** “tax shown separately” suggests `subtotal` (ex-GST), but explicitly confirm that rather than `grand_total`. The current document types include `sales_invoice`, `sales_return`, and `sales_credit_note`; `sales_debit_note` is not currently supported.
4. **Overdue KPI:** confirm whether the standalone `overdue` KPI means overdue receivables only or overdue receivables plus payables. Both sides are already available separately.
5. **Financial-year behavior is internally contradictory:** omitted `financial_year_id` defaults to the current year, while cross-year ranges are allowed only when no year is selected. Confirm whether an explicit opt-out such as `financial_year_id=all` is wanted, or whether cross-year ranges should be rejected under the current-year default.
6. **Currency:** confirm that all untagged document/payment amounts are guaranteed to be in `companies.currency`. If not, the current schema cannot identify a mixed-currency transaction; entity-level currency mismatch can only be used as a conservative `currency_mixed` guard, not as an FX conversion source.
7. **Timezone test:** source financial dates (`document_date`, `payment_date`, `entry_date`) are date-only; billed sales uses `document_date`, collections uses `payment_date`, and cash flow uses journal `entry_date`. A sale “at 23:30” does not affect these values. Confirm whether the requested test should instead cover company-local “today”/bucket boundaries or a different timestamp-based metric.
8. **Zero comparison baseline:** percentages cannot be computed when the prior amount is zero, but the approved reason-code enum has no `zero_baseline`. Confirm whether `not_supported` is acceptable for that percentage or whether to add a code.
9. **Financial-year snapshot scope:** confirm that receivable/payable and cash balances continue to include all earlier financial years as of the selected date, as the current summary does, even when a financial year is selected for period filters.

### Owner decisions received and remaining blockers

The initial nine questions above are superseded by decisions received on 2026-11-27. The owner approved nullable legacy aliases for unauthorized users; credit notes remain separate customer credit and never reduce invoice balances until a real allocation feature exists; overdue receivables exclude missing due dates and payables overdue is not part of that KPI; `include_all_financial_years=true` is the opt-in for cross-year periods; all existing amounts are assumed to be in company base currency pending business verification; `zero_baseline` and `negative_baseline` are reason codes; and balance metrics use posted source data through `as_of_date`, regardless of selected financial year.

Open findings / contract conflicts requiring owner resolution before implementation:

1. **Outstanding credit-note allocation gap — confirmed finding.** Credit note allocation to invoices is not supported; customers with credit notes still show the full invoice as outstanding. `source_document_id` is reference-only. Do not net it. Proposed smallest future design (not built): an allocation record linking credit note, invoice, amount and date, posted through the ledger with idempotency and approval rules. Tests must cover credit notes against paid, unpaid, and standalone invoices; outstanding and aging must remain unchanged, while customer credit reflects issued notes.
2. **Overdue versus existing aging API conflict.** The owner wants overdue to exclude invoices with no `due_date` and report those separately, and also wants its amount/count/buckets to agree with `/payments/outstanding-aging`. That endpoint currently substitutes `document_date` for missing `due_date` and includes such invoices in its buckets. Resolve whether the endpoint's missing-date rule may change, or whether the dashboard should preserve parity and use the existing fallback. Existing `receivables.overdue_amount` should not silently change meaning.
3. **Round-off and total equation.** There is no `round_off` field. `TradingDocumentService::calculateTotals` calculates `grand_total = subtotal + CGST + SGST + IGST + cess - reverse-charge tax (when applicable) - TDS + TCS`. Therefore `subtotal + tax + round_off = grand_total` cannot be asserted universally unless tax includes cess and the tested documents exclude reverse-charge/TDS/TCS, or a separately approved schema/contract change adds explicit round-off.
4. **Tax label.** The requested metric named “Tax collected” is actually tax charged on issued documents, independent of receipt/allocation. Recommend the frontend label “Tax on sales”; confirm whether to change from the requested display label or retain it with a clear explanatory note.
5. **Internal transfers.** Cash flow is required to exclude transfers between payment-method-linked accounts, but the current schema has no explicit cash-transfer model/flag. Until a classification rule/source is approved, cash-flow intervals should be `not_supported`, not guessed.
6. **Subtotal definitions confirmed from code, consistency still requires tests.** `subtotal` is the sum of taxable line amounts after per-line percentage discounts and before tax. There is no document-level discount. Return conversion copies line discount snapshots. A rounded total cannot be tested as a separate round-off because no such field exists. Add exact-total tests for domestic tax, zero tax, discount, credit note, and the formula with cess/TDS/TCS/reverse-charge as applicable; reconcile subtotal to sales ledger, and GST components to available tax ledger mappings.
7. **Balance sources and year-end:** receivables and customer credit are document/allocation-derived; cash is posted-journal-derived. Do not sum ledger receivable control totals a second time. No closing/carry-forward service or opening-balance journal mechanism was found; financial years can be marked open/closed, but the dashboard should aggregate source documents/posted journal entries once through the as-of date. Verify with cross-year tests because manually posted opening journals may still exist.
8. **Currency audit result:** **Assumption pending business-owner verification:** no record-level currency exists. All existing documents, payments and journals are interpreted as company base currency (INR in current deployment). A read-only SELECT-only check ran against the configured local MySQL database `crm` (`APP_ENV=local`): documents linked to parties with no GSTIN or any non-`IN` party address = **0** (0 returned); payments with the same party criteria = **0** (0 returned). This only identifies candidate counterparties; it does not prove that every transaction is in INR. No financial details were returned because there were no candidate rows.

Reproducible read-only query:

```sql
SELECT 'document' AS record_type, d.company_id, d.id AS record_id,
       d.document_type AS record_subtype, p.id AS party_id, p.display_name, p.gstin
FROM trading_documents d
JOIN parties p ON p.id = d.party_id AND p.company_id = d.company_id
WHERE p.gstin IS NULL
   OR EXISTS (
       SELECT 1 FROM party_addresses a
       WHERE a.party_id = p.id AND a.company_id = p.company_id
         AND UPPER(a.country) <> 'IN'
   )
UNION ALL
SELECT 'payment', t.company_id, t.id, t.direction, p.id, p.display_name, p.gstin
FROM payments t
JOIN parties p ON p.id = t.party_id AND p.company_id = t.company_id
WHERE p.gstin IS NULL
   OR EXISTS (
       SELECT 1 FROM party_addresses a
       WHERE a.party_id = p.id AND a.company_id = p.company_id
         AND UPPER(a.country) <> 'IN'
   );
```
9. **Date/time and wrapper semantics:** `subtotal` is after line discounts and before tax. Metric wrappers must include base currency, `metric_type`, and either period or as-of date. Date-only records never shift with timezone. Test local “today”/bucket behavior at 23:30/00:30 in different company timezones and prove a date of the 31st remains in its stored month.

The timezone migration is additive/reversible and its complete code is shown in `FRONTEND_API_GUIDE.md`; it is not created or run. Company create/update and response behavior, IANA validation, `company.manage` authorization, and audit logging must be implemented only after the remaining contract is approved.

### Company timezone migration preview (not created or run)

```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table): void {
            $table->string('timezone', 64)->default('Asia/Kolkata');
        });
    }

    public function down(): void
    {
        Schema::table('companies', function (Blueprint $table): void {
            $table->dropColumn('timezone');
        });
    }
};
```

The proposed migration is additive, reversible, and changes no financial records; adding the default initializes the new setting only. The planned update uses the existing `company.manage` route permission, validates IANA identifiers, and relies on existing `company.updated` audit logging. If approved, migration execution must be verified against the isolated SQLite test database only; never run it against a persistent database. The requested timezone coverage must not change stored document/payment/journal dates or timestamps.

### Frontend handoff if approved

- Read canonical `metrics.*` wrappers and check `available` before rendering; map `permission_required` to a no-access state, `not_supported` to an unavailable-widget state, `no_data_in_period` to an unavailable comparison, and `currency_mixed`/`forbidden_scope` to safe blocked states.
- Keep using legacy aliases only during migration; treat their amounts/counts as nullable when the caller lacks permissions.
- Send selected company context plus date/FY/entity filters; include company and filters in client cache keys, cancel stale requests on changes, and never calculate totals from transaction pages.
- Render money as decimal strings in `meta.currency`; show the GST estimate label/basis and never call it filed/final. Do not display unavailable compliance/attention/reconciliation values as zero or “filed.”
- Render trends using returned period boundaries; tolerate empty arrays only when `available: true`; show comparisons as unavailable when their wrapper says so.

### Required verification after approval

- Filters: month/quarter ranges, inclusive boundaries, leap-year dates, company-local today/bucket boundaries, selected-year containment with 422, ranges crossing financial years, and the 366-day cap.
- Comparisons/trends: immediately preceding equal-length periods, no prior posted data, pre-first-financial-year comparisons, zero baseline, daily/weekly/monthly bucket selection, and zero-filled empty buckets.
- Finance: issued/draft/cancelled invoices, sales returns/credit notes and debit-note limitation, allocated/unallocated payment receipts and customer advances, posted-only inclusion, needs-review/pending/failed exclusion, aging buckets, customer credit behavior, large exact decimal totals, and base/mixed currency.
- Security: company membership and scoped-token isolation, every module permission matrix case, denied data absent from all aliases/metrics/trends/comparisons, and true zero versus each unavailable reason.
- Timezone/company settings: IANA validation, owner/company.manage authorization, audit entry, company GET/PUT serialization, local date boundaries, and confirmation stored financial dates/timestamps do not change.
- Operations: run migration only after checking the configured test connection is isolated SQLite `:memory:` with empty `DB_URL`; execute no migration against persistent databases.

None of these application tests or migrations were run for this documentation/approval phase.

**Approval gate:** No API/controller/service/test code, migration file, or database migration should be started until the response-shape compatibility change and the remaining decisions above are approved.

## Dashboard summary API — Phase 3 implementation outcome

The 2026-11-27 proposal above is historical. Phase 3 is implemented on `audit-phase-3` as an additive extension of the existing company-scoped `/api/v1/dashboard/summary`; no duplicate route was added. The existing top-level response keys remain compatible for permitted callers. New `meta` and `metrics` fields expose company/currency/timezone, selected date and financial-year context, UTC generation time, and individually permission-gated metric wrappers. Unauthorized legacy finance aliases are `null`.

The endpoint now validates inclusive `from_date`/`to_date`/`as_of_date`, selected company financial-year membership, `legal_entity_id`, and the `include_all_financial_years` cross-year opt-in. Summary queries aggregate in SQL and are bounded by source dimensions and at most 366 chart buckets. The company IANA timezone is persisted using an additive migration, defaulting to `Asia/Kolkata`; the migration test asserts SQLite `:memory:` and does not migrate any persistent database. Existing payment aging now shares the same bucket/date-range calculation as the dashboard, preserving its missing-due-date fallback to `document_date`.

Implemented source-backed metrics include signed posted billed sales, tax-on-sales components, total invoiced, posted receipt collections, customer advances/credits, receivables/payables and aging, overdue receivables, no-due-date count/amount, linked-account cash position, estimated GST, drafts, trend series, top customers, and pending approvals. Credit notes/returns reduce billed sales and sales tax in their own document-date period but remain separate customer credit and do not reduce invoice balances. Collections use receipt date and include unallocated amounts; advances are reported separately. Cash position uses posted journal lines on payment-method-linked accounts.

Still explicitly unavailable (`not_supported`): cash flow (no reliable internal-transfer classifier), attention items (no authoritative feed), normalized recent activity/outcome, reconciliation exceptions (no bank-reconciliation exception source/route), and compliance obligations with due dates/owners. Sales debit notes are unsupported by the document lifecycle. The GST metric remains an estimate based on issued sales/purchase invoice tax totals; it is not a filing/final liability calculation and does not net returns/credit notes or apply statutory eligibility/set-off. Company base-currency interpretation is an existing-schema assumption pending business-owner verification; records have no currency field.

Focused dashboard coverage verifies the compatibility fixture, filters, company membership isolation, per-widget permission denial, posted invoice and credit-note sign handling, tax components, partial payment allocation, aging parity with `/payments/outstanding-aging`, no-due-date fallback, customer credit/advances, linked-account cash, daily trend totals/boundaries, no-prior-period comparison, empty data, and large exact decimal aggregation. The original totals formula remains unchanged and is exercised by existing sales/purchase tests; no round-off field or unrelated accounting behavior was changed.

Verification:

| Command/check | Result |
|---|---|
| `php artisan test` | **PASS** — 95 tests, 1,500 assertions |
| `vendor/bin/pint --test` | **PASS** |
| `composer audit` | **PASS** — no security vulnerability advisories |
| `git diff --check` | **PASS** — no whitespace errors (Git reported only line-ending normalization warnings) |
| `php artisan test --filter=DashboardSummaryMetricsTest` | **PASS** — 2 tests, 96 assertions |
| `php artisan test --filter=DashboardTest` | **PASS** — 4 tests, 39 assertions |
| `php artisan test --filter=CompanyTimezoneTest` | **PASS** — 3 tests, 28 assertions; explicitly SQLite `:memory:` |
| `php artisan test --filter=test_receipts_payments_and_advance_allocations_post_balanced_journals` | **PASS** — 1 test, 70 assertions |
| `php artisan test --filter=StockRemovalMigrationTest` | **PASS** — 1 test, 34 assertions; rollback now targets its named migration instead of assuming it is the latest migration |
| Read-only SELECT reconciliation against configured `mysql:crm` | **PASS** — no document grand-total formula mismatches and no company-level signed sales-to-ledger differences; no rows were modified |

This is a **partial summary API**, not a complete live dashboard/executive feed. No frontend or unrelated backend feature was changed. Phase 3B has not started; currency verification and the missing authoritative sources/classifiers remain future decisions.
