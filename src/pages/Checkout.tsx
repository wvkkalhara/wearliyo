import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Empty, Field, Go, Loading, usePage } from '@/components/ui';
import { brand } from '@/config/brand.config';
import { api, ApiFailure } from '@/lib/api';
import { usd } from '@/lib/currency';
import { kvGet, kvSet } from '@/lib/offlineDb';
import { clearBag, useApp } from '@/lib/store';
import { AddressSchema, type Address, type ShippingRate } from '@/shared/schemas';
import { BagLines } from './Bag';

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const countries = brand.shippingCountries.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name));
const NEEDS_STATE: Record<string, string> = { US: 'State', CA: 'Province', AU: 'State', JP: 'Prefecture', BR: 'State', MX: 'State' };
const NO_ZIP = ['AE', 'HK'];

interface Saved {
  email: string;
  address: Address;
}
export default function Checkout() {
  const { step } = useParams();
  return step === 'return' ? <Return /> : <Form />;
}

function Form() {
  usePage('Check out');
  const bag = useApp((s) => s.bag);
  const loaded = useApp((s) => s.loaded);
  const online = useApp((s) => s.online);
  const mock = useApp((s) => s.boot?.mockMode);
  const here = useApp((s) => (s.boot?.shipsHere ? s.boot.country : 'US'));
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [a, setA] = useState<Address>({ name: '', address1: '', address2: '', city: '', stateCode: '', countryCode: here, zip: '', phone: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rate, setRate] = useState<ShippingRate | null>(null);
  const [subtotal, setSubtotal] = useState<number | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useRef({ id: '', for: '' });
  const set = (p: Partial<Address>) => setA((x) => ({ ...x, ...p }));

  useEffect(() => {
    void kvGet<Saved>('checkout').then((s) => {
      if (!s) return;
      setEmail(s.email);
      setA(s.address);
    });
  }, []);

  const items = bag.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity }));
  const cart = JSON.stringify(items);
  const enough = (!NEEDS_STATE[a.countryCode] || a.stateCode.length > 1) && (NO_ZIP.includes(a.countryCode) || a.zip.length > 2);
  useEffect(() => {
    setRate(null);
    if (!items.length || !enough || !online) return;
    let live = true;
    setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const q = await api.quote(items, { countryCode: a.countryCode, stateCode: a.stateCode, zip: a.zip });
        if (!live) return;
        setSubtotal(q.subtotalUsd);
        setRate(q.rates[0] ?? null);
        setErrors((e) => ({ ...e, form: '' }));
      } catch (e) {
        if (live) setErrors((x) => ({ ...x, form: (e as Error).message }));
      } finally {
        if (live) setQuoting(false);
      }
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
      setQuoting(false);
    };
  }, [cart, a.countryCode, a.stateCode, a.zip, enough, online]);

  if (!loaded) return null;
  if (!bag.length)
    return (
      <Empty title="Your bag is empty" action={<Go to="/shop" className="btn btn-main">See the shop</Go>} />
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    const say: Record<string, string> = { name: 'Enter the full name for the parcel.', address1: 'Enter the street address.', city: 'Enter the town or city.' };
    for (const i of AddressSchema.safeParse(a).error?.issues ?? []) found[String(i.path[0])] = say[String(i.path[0])] ?? 'Check this field.';
    if (!/^\S+@\S+\.\S+$/.test(email)) found.email = 'Enter an email we can send your order to.';
    if (NEEDS_STATE[a.countryCode] && a.stateCode.length < 2) found.stateCode = `Enter the ${NEEDS_STATE[a.countryCode]!.toLowerCase()} code.`;
    if (!NO_ZIP.includes(a.countryCode) && a.zip.length < 3) found.zip = 'Enter the postcode.';
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    setBusy(true);
    const address = AddressSchema.parse(a);
    // The same key for the same request means a double tap can never make two orders.
    const request = JSON.stringify([cart, email, address]);
    if (key.current.for !== request) key.current = { id: crypto.randomUUID(), for: request };
    try {
      await kvSet('checkout', { email, address } satisfies Saved);
      const o = await api.createOrder({ items, email, shippingAddress: address, idempotencyKey: key.current.id });
      await kvSet('orderTokens', { ...(await kvGet<Record<string, string>>('orderTokens')), [o.orderId]: o.trackingToken });
      location.assign(o.approveUrl);
    } catch (err) {
      const f = err as ApiFailure;
      setErrors({ form: f.message, ...Object.fromEntries((f.details ?? []).map((d) => [d.path.split('.').pop()!, d.message])) });
      setBusy(false);
    }
  };

  const input = (k: keyof Address, label: string, props: React.ComponentProps<'input'> = {}) => (
    <Field label={label} error={errors[k]}>
      <input className="field" value={a[k]} aria-invalid={Boolean(errors[k])} onChange={(e) => set({ [k]: e.target.value })} {...props} />
    </Field>
  );
  const total = (subtotal ?? 0) + (rate?.rateUsd ?? 0);
  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="mx-auto grid max-w-5xl items-start gap-x-14 gap-y-10 pt-2 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pt-0">
      <div>
        <h1 className="title mb-2">Check out</h1>
        <p className="mb-6 text-muted">No account needed.</p>
        {params.get('canceled') && <p className="mb-6 rounded-lg border border-accent/40 px-4 py-3">The payment was cancelled and you have not been charged. Your bag is still here.</p>}
        <div className="space-y-4">
          <Field label="Email" error={errors.email} hint="For your receipt and tracking link.">
            <input className="field" type="email" autoComplete="email" autoCapitalize="none" value={email} aria-invalid={Boolean(errors.email)} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {input('name', 'Full name', { autoComplete: 'name' })}
          <Field label="Country">
            <select className="field" autoComplete="country" value={a.countryCode} onChange={(e) => set({ countryCode: e.target.value, stateCode: '' })}>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          {input('address1', 'Address', { autoComplete: 'address-line1' })}
          {input('address2', 'Flat, suite or unit (optional)', { autoComplete: 'address-line2' })}
          <div className="grid grid-cols-2 gap-3">
            {input('city', 'Town or city', { autoComplete: 'address-level2' })}
            {!NO_ZIP.includes(a.countryCode) && input('zip', a.countryCode === 'US' ? 'ZIP code' : 'Postcode', { autoComplete: 'postal-code' })}
            {NEEDS_STATE[a.countryCode] && input('stateCode', `${NEEDS_STATE[a.countryCode]} code`, { autoComplete: 'address-level1', maxLength: 3, placeholder: a.countryCode === 'US' ? 'CA' : undefined, onChange: (e) => set({ stateCode: e.target.value.toUpperCase() }) })}
          </div>
          {input('phone', 'Phone (optional)', { type: 'tel', autoComplete: 'tel' })}
        </div>
      </div>
      <aside aria-label="Order summary" className="lg:sticky lg:top-8">
        <BagLines lines={bag} />
        <dl className="mt-4 space-y-2 text-[0.9375rem]">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="tabular-nums">{usd(subtotal ?? bag.reduce((n, l) => n + l.priceUsd * l.quantity, 0))}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">
              Shipping
              {rate && (
                <span className="block text-sm">
                  {rate.minDays} to {rate.maxDays} business days after printing
                </span>
              )}
            </dt>
            <dd className="text-right tabular-nums">{rate ? (rate.rateUsd ? usd(rate.rateUsd) : 'Free') : quoting ? 'Checking' : 'Enter your address'}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-3 text-lg">
            <dt>Total in US dollars</dt>
            <dd className="tabular-nums">{rate ? usd(total) : '…'}</dd>
          </div>
        </dl>
        {errors.form && (
          <p role="alert" className="mt-4 text-bad">
            {errors.form}
          </p>
        )}
        <button type="submit" className="btn btn-main mt-5 w-full !min-h-12" disabled={busy || !online || !rate}>
          {!online ? 'Connect to the internet to pay' : busy ? 'Opening payment' : mock ? 'Continue to test payment' : 'Continue to PayPal'}
        </button>
        <p className="mt-3 text-sm text-muted">
          {mock ? 'Sandbox mode. No money is taken and nothing is printed.' : 'You can pay by card or PayPal on the next page. We never see your card number.'} By ordering you accept the{' '}
          <Go to="/legal/terms" className="link">
            terms
          </Go>{' '}
          and{' '}
          <Go to="/legal/returns" className="link">
            returns policy
          </Go>
          . Import duty may be due in some countries.
        </p>
      </aside>
    </form>
  );
}

function Return() {
  usePage('Finishing your order');
  const [params] = useSearchParams();
  const go = useNavigate();
  const orderId = params.get('order') ?? '';
  const token = params.get('token') ?? '';
  const sandbox = params.get('sandbox') === '1';
  const [error, setError] = useState('');
  const started = useRef(false);
  const finish = async () => {
    setError('');
    try {
      await api.capture(orderId, token);
      clearBag();
      const tokens = await kvGet<Record<string, string>>('orderTokens');
      void go(`/orders/${orderId}${tokens?.[orderId] ? `#t=${tokens[orderId]}` : ''}`, { replace: true, state: { fresh: true } });
    } catch (e) {
      started.current = false;
      setError((e as Error).message);
    }
  };
  const once = () => {
    if (started.current) return;
    started.current = true;
    void finish();
  };
  useEffect(() => {
    if (!sandbox && orderId && token) once();
  }, []);
  if (!orderId || !token) return <Empty title="This payment link is incomplete" action={<Go to="/bag" className="btn btn-main">Back to your bag</Go>} />;
  if (error)
    return (
      <Empty
        title="The payment did not finish"
        action={
          <>
            <button type="button" className="btn btn-main" onClick={once}>
              Try again
            </button>
            <Go to="/checkout" className="btn btn-quiet">
              Back to checkout
            </Go>
          </>
        }
      >
        {error} Trying again is safe. An order is never charged twice.
      </Empty>
    );
  if (sandbox)
    return (
      <Empty
        title="Test payment"
        action={
          <>
            <button type="button" className="btn btn-main" onClick={once}>
              Approve test payment
            </button>
            <Go to="/checkout?canceled=1" className="btn btn-quiet">
              Cancel
            </Go>
          </>
        }
      >
        In live mode this step happens on PayPal. Here no money moves.
      </Empty>
    );
  return <Loading label="Confirming your payment" />;
}
