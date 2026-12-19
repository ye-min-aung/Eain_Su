# KBZPay and Wave Money integration

Eain Su currently records repayments that household members make outside the app. The money is owed to the household member who covered an expense. An integration that settles all collections to Eain Su's merchant account would change who receives those funds.

## Provider research

- KBZPay publishes merchant partner onboarding and MMQR information. Its public partner material describes payment acceptance and merchant settlement. [KBZPay MMQR](https://www.kbzpay.com/en/products/mmqr)
- Wave Money offers an online merchant API and onboarding support. Its public Pay with Wave page describes payment notifications and settlement to a merchant's bank account or wallet. [Pay with Wave](https://www.wavemoney.com.mm/partner/pay-with-wave/)

The public material reviewed does not establish an approved way for Eain Su to send each repayment directly to a different household member. Ask the providers whether they support this payment flow before accepting customer funds.

## Implementation dependency

Once a provider confirms the recipient model, use its official sandbox contract and credentials. Keep signing keys on the API. Tie each provider reference to one expense share and expected MMK amount. Verify callbacks with the provider's documented signature and reconcile amount, currency, recipient, and transaction status before recording a settlement. A retry or duplicate callback must leave the same settlement record.
