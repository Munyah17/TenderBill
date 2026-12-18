-- Tender Bill App — paid tools: preferences, price estimates, generated docs
-- Run after 0007_listing_fees.sql.
-- 1) profiles.preferences stores each user's preferred industries,
--    procurement types and keywords for the personalised tender feed.
-- 2) price_items is a curated estimate database (USD) covering Zimbabwe,
--    South Africa and China — indicative prices for BoQ/BoM drafting.
-- 3) generated_docs persists BoQ / BoM / invoice / quotation drafts.

alter table public.profiles
  add column if not exists preferences jsonb not null default '{}';

-- ============ price estimate database ============
create table public.price_items (
  id bigint generated always as identity primary key,
  category text not null,           -- ict|cctv|solar|networking|maintenance|construction|stationery|vehicles|medical|labour
  item text not null,
  spec text not null default '',
  unit text not null default 'each',
  price_zw numeric(12,2) not null,  -- indicative USD estimate, Zimbabwe market
  price_za numeric(12,2) not null,  -- indicative USD estimate, South Africa
  price_cn numeric(12,2) not null,  -- indicative USD estimate, China (FOB-style)
  source_note text not null default 'Indicative market estimate'
);
alter table public.price_items enable row level security;
-- readable by any signed-in user; the API enforces the paid-tier gate
create policy price_items_select on public.price_items for select to authenticated using (true);

insert into public.price_items (category, item, spec, unit, price_zw, price_za, price_cn, source_note) values
-- ICT hardware
('ict','Laptop (business class)','Intel i5 / 8GB / 256GB SSD','each',850,700,480,'Indicative'),
('ict','Laptop (entry level)','Celeron / 8GB / 256GB','each',450,380,260,'Indicative'),
('ict','Desktop computer','i5 / 8GB / 256GB + monitor','set',700,580,420,'Indicative'),
('ict','LED monitor','24 inch FHD','each',150,120,85,'Indicative'),
('ict','Multifunction laser printer','Print/scan/copy A4','each',350,290,190,'Indicative'),
('ict','Laser toner cartridge','Compatible, ~1.5k pages','each',80,60,22,'Indicative'),
('ict','UPS backup unit','1500VA line-interactive','each',150,120,70,'Indicative'),
('ict','Tablet','10 inch, 64GB','each',300,240,130,'Indicative'),
('ict','Projector','3000+ lumens, HDMI','each',450,380,240,'Indicative'),
('ict','Rack server','Entry tower/1U, 16GB','each',2500,2100,1400,'Indicative'),
('ict','External hard drive','2TB USB 3.0','each',95,75,45,'Indicative'),
('ict','Heavy-duty shredder','Cross-cut, 20L bin','each',220,180,110,'Indicative'),
-- Software & licensing
('software','Office suite licence','Per user, annual','user/yr',180,150,60,'Indicative'),
('software','Endpoint antivirus','Per device, annual','device/yr',40,32,12,'Indicative'),
('software','Website design & build','5-10 page business site','job',3000,2600,1200,'Indicative'),
('software','Custom software development','Mid-senior dev day rate','day',350,300,150,'Indicative'),
('software','Accounting/ERP setup','Small org implementation','job',4500,4000,2000,'Indicative'),
-- CCTV & security
('cctv','IP camera','4MP PoE dome/bullet','each',90,70,32,'Indicative'),
('cctv','Analog HD camera','2MP bullet','each',55,42,18,'Indicative'),
('cctv','NVR recorder','16 channel PoE','each',400,330,160,'Indicative'),
('cctv','DVR recorder','8 channel','each',220,180,95,'Indicative'),
('cctv','Surveillance HDD','4TB surveillance grade','each',130,105,62,'Indicative'),
('cctv','Access control kit','Controller + reader + locks','set',750,620,320,'Indicative'),
('cctv','Biometric reader','Fingerprint, standalone','each',280,230,95,'Indicative'),
('cctv','Intruder alarm kit','Panel + PIRs + siren','set',380,300,140,'Indicative'),
('cctv','Electric fence energizer','8J dual zone','each',420,340,190,'Indicative'),
('cctv','Electric fence installation','Materials + labour','per m',20,16,10,'Indicative'),
('cctv','Boom gate','Automatic barrier, 4-6m','each',2200,1850,900,'Indicative'),
('cctv','CCTV installation labour','Per camera point','point',45,40,15,'Indicative'),
-- Solar & energy
('solar','Solar panel','550W mono half-cell','each',150,120,70,'Indicative'),
('solar','Hybrid inverter','5kVA 48V','each',800,660,380,'Indicative'),
('solar','Hybrid inverter','3kVA 24V','each',450,380,240,'Indicative'),
('solar','Lithium battery','5kWh LiFePO4 wall/rack','each',1400,1200,750,'Indicative'),
('solar','Gel battery','200Ah 12V','each',350,290,160,'Indicative'),
('solar','Charge controller','60A MPPT','each',120,95,45,'Indicative'),
('solar','Solar water pump','Submersible, 0.75-1.5kW','each',1200,1000,550,'Indicative'),
('solar','Solar geyser','150L high pressure','each',950,800,480,'Indicative'),
('solar','Solar mounting kit','Roof rail set per panel','panel',35,28,12,'Indicative'),
('solar','DC/solar cabling','6mm twin, per metre','per m',2.5,2,0.8,'Indicative'),
('solar','Generator','6.5kVA diesel/petrol','each',1500,1250,620,'Indicative'),
('solar','Solar installation labour','Per kW installed','kW',80,90,40,'Indicative'),
-- Networking & comms
('networking','Cat6 cable','305m box UTP','box',95,78,45,'Indicative'),
('networking','Cat6 termination point','Cable + socket + labour','point',35,30,12,'Indicative'),
('networking','Network switch','24-port gigabit managed','each',260,210,95,'Indicative'),
('networking','Network switch','8-port gigabit','each',55,45,18,'Indicative'),
('networking','Wi-Fi access point','Ceiling, dual-band','each',150,120,55,'Indicative'),
('networking','Router/firewall','SMB VPN router','each',220,180,85,'Indicative'),
('networking','Fibre optic cable','Per metre, incl. laying','per m',4,3.2,1.5,'Indicative'),
('networking','PABX system','8-32 extension IP PBX','each',850,700,350,'Indicative'),
('networking','Two-way radio','UHF handheld','each',180,150,60,'Indicative'),
('networking','Network cabinet','12U wall mount + PDU','each',190,160,75,'Indicative'),
-- Construction & works (BoQ staples)
('construction','Cement','50kg bag, PC42.5','bag',11,9.5,7.5,'Indicative'),
('construction','Common brick','Standard clay','each',0.38,0.3,0.22,'Indicative'),
('construction','Face brick','Plaster/face','each',0.55,0.45,0.3,'Indicative'),
('construction','Pit sand','Per cubic metre','m3',22,18,12,'Indicative'),
('construction','River sand','Per cubic metre','m3',25,20,13,'Indicative'),
('construction','Concrete stone','3/4 inch, per cubic metre','m3',30,24,15,'Indicative'),
('construction','Deformed rebar','Y12 high-tensile','kg',1.2,1.05,0.75,'Indicative'),
('construction','IBR roofing sheet','0.47mm Chromadek','per m',9,7.5,4.5,'Indicative'),
('construction','Roofing timber','38x114 SA pine','per m',3.2,2.8,1.8,'Indicative'),
('construction','Interior paint','20L premium acrylic','bucket',75,65,35,'Indicative'),
('construction','PVC pipe','110mm soil, 6m length','each',28,23,12,'Indicative'),
('construction','Copper piping','15mm, per metre','per m',6,5,2.8,'Indicative'),
('construction','Borehole drilling','Incl. casing, Harare area','per m',35,42,20,'Indicative'),
('construction','Security fencing','Diamond mesh + posts','per m',18,15,8,'Indicative'),
('construction','Paving bricks','Interlocking 60mm','m2',12,10,6,'Indicative'),
-- Labour & services
('labour','General builder','Skilled, day rate','day',35,45,25,'Indicative'),
('labour','Electrician (registered)','Day rate','day',60,80,40,'Indicative'),
('labour','Plumber','Day rate','day',55,75,40,'Indicative'),
('labour','IT technician call-out','Per visit, Harare','visit',50,60,20,'Indicative'),
('labour','Guard (security services)','Per guard, monthly','month',280,420,250,'Indicative'),
('labour','Office cleaning','Per m2 monthly contract','m2/mo',0.6,0.8,0.4,'Indicative'),
-- Stationery & office
('stationery','A4 paper','80gsm, 5-ream box','box',28,24,16,'Indicative'),
('stationery','Office desk','1200mm laminate','each',200,170,90,'Indicative'),
('stationery','Office chair','High-back ergonomic','each',130,110,55,'Indicative'),
('stationery','Filing cabinet','4-drawer steel','each',180,150,70,'Indicative'),
('stationery','PPE set','Helmet + vest + boots','set',55,45,20,'Indicative'),
-- Vehicles & plant
('vehicles','Diesel','Per litre','litre',1.45,1.2,1.0,'Indicative'),
('vehicles','Petrol','Per litre','litre',1.5,1.25,1.05,'Indicative'),
('vehicles','Light truck tyre','7.50R16','each',160,140,75,'Indicative'),
('vehicles','Vehicle service kit','Filter + oil set','kit',85,75,45,'Indicative'),
-- Medical & consumables
('medical','Nitrile gloves','Box of 100','box',9,8,5,'Indicative'),
('medical','Surgical masks','Box of 50','box',8,7,4,'Indicative'),
('medical','First aid kit','Workplace medium','kit',65,55,30,'Indicative');

-- ============ generated documents (BoQ / BoM / invoice / quotation) ============
create table public.generated_docs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('boq','bom','invoice','quotation')),
  title text not null default '',
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.generated_docs enable row level security;
create policy generated_docs_select on public.generated_docs for select to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)));
create policy generated_docs_insert on public.generated_docs for insert to authenticated
  with check (user_id = auth.uid() and (org_id is null or public.is_org_member(org_id)));
create policy generated_docs_update on public.generated_docs for update to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)));
create policy generated_docs_delete on public.generated_docs for delete to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_admin(org_id)));
