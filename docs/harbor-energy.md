# Harbor City demand and Mátra generation

Harbor City is a fictional second urban load on Mátra's grid. The map compresses a metropolis
into 18 inspectable districts. The 620 buildings represent neighbourhoods. Their number and
size do not determine their consumption. The meters describe the whole city.

## Control energy animation

**Animate energy** in the 3D toolbar controls the flow markers, cooling fans
and diagram pulses. The viewer starts with your system motion preference.
You can turn animation on for this visit while keeping camera transitions
off. Changing your system preference while the view is open resets the toggle.

The meters advance every 100 ms using elapsed time, even with animation off.
**Diagnostics** shows **Animating** for continuous energy motion and
**Navigating** while the camera moves. When the viewer only redraws on
changes, it shows **Idle** and leaves FPS blank. Switching animation off
does not disconnect the grid, change demand or pause the energy meter.

## Reproduce the peak

1. Open Mátra in the demo and switch on the nuclear plant. Keep the grid, towns and data centre
   connected. Move **Workload** to 100%.
2. Open **City demand**. Select **16:00**, **Heatwave**, **100%** electrification and leave
   **Demand response** off. The city requests **13.42 GW**.
3. Select **Use base only** to run the original ten units. The city receives roughly
   10.7–10.9 GW. The exact amount varies with computer activity.
4. Press **Enable reserve**. Watch the extra generators, net output, losses and city shortfall.
   At steady supply the shortfall returns to zero. Switch back to mild weather and no added
   electrification to watch the reserve return to standby.
5. Use **Open Harbor City** to keep the session running. In **City demand** select **Districts**
   and choose Crown Square. Inspect a building or a streetlight mounting and use the address
   bar to copy its link.

The hour control chooses a snapshot. The 24-hour chart compares that snapshot with the other
hours under the same conditions. The session meter integrates GW over actual elapsed hours
in the viewer. Changing the hour does not advance this meter by an hour. Demand response
reports the part of the current load put off until later. It does not claim an annual energy saving.

## City electricity budget

The [NYC Comptroller's demand report](https://comptroller.nyc.gov/reports/meeting-new-york-citys-energy-demand-challenge/)
gives a reference of approximately 50,000 GWh per year for New York City. At a constant annual
average, 5,708 MW × 8,760 hours gives 50,002 GWh after rounding. That is the mean of the
model's mild-day profile. The simulated heatwave reaches 10.91 GW at 16:00 before additional
electrification. For scale, [NYISO's preliminary 2025 planning table](https://www.nyiso.com/documents/20142/51270164/CRP_KeyTopics_TPAS_050625.pdf/2c8b0041-f925-a50b-c2f5-64be0cebe743#page=7)
projected a 10.79 GW Zone J peak for 2026. That figure was a forecast.

The sector splits, hourly curves, equipment loads, weather and flexibility factors are illustrative.
[NYC's municipal energy budget](https://www.nyc.gov/site/dcas/agencies/heat-light-power.page)
informed the public services included here. Each district represents its main use. The model
accounts for electricity, including electric heating and transport. Direct fuel combustion and
purchased steam fall outside the meter. Electrification adds demand for services switching to
electricity. At 100% the full modeled increment applies.

| Sector | Districts | Mean MW | Examples of electric loads |
| --- | --- | ---: | --- |
| Offices and shops | D08, D09, D10 | 1,550 | HVAC, lifts, lights, refrigeration, equipment |
| Homes | D01, D12, D15, D16 | 990 | Electric heat and hot water, cooling, cooking, appliances |
| Transport | D03, D13, D17 | 790 | Rail traction, terminals, ferries, vehicle charging |
| Industry | D06, D07 | 720 | Workshops, cranes, motors and process heat |
| Culture and leisure | D04, D14 | 460 | Venues, parks, hotels, restaurants |
| Public services | D11 | 370 | Civic buildings, emergency services, street lighting, signals |
| Healthcare | D05 | 300 | Hospitals, ventilation, laboratories |
| Education | D02 | 280 | Schools, universities, research |
| Infrastructure | D18 | 248 | Water, wastewater, waste treatment, telecommunications |

The data centre has a separate connection. Its demand is counted once. The existing towns
receive at least a quarter of the power left after line losses and data centre use. They absorb any
surplus, so the simulation does not forecast a separate minimum town demand.

## Sizing the extra generation

The original plant produces 20 GW from ten 2 GW units. Each of the 16 modules in the new
annex adds up to 0.30 GW. Its 4.80 GW reserve brings total modeled net capacity to **24.80 GW**.

- For plant output P in GW, grid delivery is P − 0.0015 × P². This gives 0.60 GW of losses at
  the original 20 GW. The line coefficient stays fixed as generation grows.
- At full workload the 5 GW data centre fluctuates by up to 3%. The 5.15 GW upper bound
  includes cooling. Expanding the plant leaves that load unchanged.
- Under the largest city request, required grid delivery is 5.15 + 13.42426 ÷ 0.75 ≈ 23.049 GW.
  The lower solution for P is 23.9063 GW. That leaves approximately 0.89 GW of generating
  capacity unused even at this conservative peak. A disconnected load or a plant still ramping
  can show a temporary shortfall.
- Extra generation is dispatched against demand. The original plant remains available in the
  standalone nuclear fixture. All values and time scales are for an interactive illustration.
  The model contains no reactor controls, network stability analysis or operating predictions.

## Six ways to increase electricity production

Only the first idea is included in the dispatch model. The remaining options are research
directions, with no assumed gains in the reported 24.80 GW. A project may address more than
one constraint, so adding independent estimates would risk double counting.

| Idea | How it could produce more electricity | Evidence and limits |
| --- | --- | --- |
| Build additional modular units | Increase installed capacity at an existing generation site. The demo gives each module its own inspection hierarchy and grid path. | The [Darlington project](https://www.opg.com/stories/opg-darlington-small-modular-reactor-project-passes-significant-milestones/) uses a 300 MW reference design. [Canada's regulator](https://www.cnsc-ccsn.gc.ca/eng/reactors/regulatory-hold-points/new-reactors/) records a construction milestone in March 2026. The fictional 16-unit layout and fast response are simulation choices. |
| Replace aging steam turbines | Convert more of the available steam energy into electricity. | [Bruce Power's 2025 agreement](https://www.brucepower.com/2025/11/24/bruce-power-signs-exclusive-agreement-with-siemens-energy-canada-for-new-steam-turbines-to-increase-output-power-ontarios-clean-energy-future/) projects about 125 MW across four units after replacement in 2028–31. Actual gains depend on the existing turbines. |
| Improve measurement precision | More accurate instrumentation can support an application for a small licensed increase in reactor power. | The [U.S. Nuclear Regulatory Commission](https://www.nrc.gov/licensing-applications/operating-reactor-licensing/power-uprates/types-power-uprates) describes measurement uncertainty recapture below 2% of reactor power. The electric gain requires plant-specific evaluation and approval. |
| Detect equipment problems earlier | Digital twins could help maintenance teams avoid forced outages and produce more GWh over a year. | [Idaho National Laboratory](https://inl.gov/feature-story/making-digital-twins-to-monitor-and-control-tomorrows-reactor-designs/) describes component health monitoring and a [2025 research partnership](https://inl.gov/news-release/idaho-national-laboratory-accelerates-nuclear-energy-projects-with-amazon-web-services-cloud-and-ai-technologies/). One avoided full day offline at 2 GW would recover up to 48 GWh without raising peak MW. |
| Evaluate longer refuelling intervals | Qualified advanced fuel could reduce the frequency of planned outages and raise annual production. | [DOE's overview](https://www.energy.gov/ne/articles/what-criticality-and-7-other-misunderstood-nuclear-energy-terms) and [2025 laboratory examination](https://www.energy.gov/ne/articles/national-lab-starts-examination-ge-vernovas-advanced-nuclear-fuel) describe the potential and the testing still needed. Other maintenance may still require outages. |
| Test higher-efficiency power conversion | Future compatible high-temperature plants could use supercritical carbon dioxide cycles to turn a larger share of heat into electricity. | [Southwest Research Institute's STEP pilot](https://www.swri.org/newsroom/press-releases/step-demo-supercritical-co2-pilot-plant-generates-electricity-the-first-time) demonstrated electricity generation. Suitability for an existing steam plant and commercial nuclear performance remain unproven. |

The [US Department of Energy's 2026 UPRISE programme](https://www.energy.gov/articles/fact-sheet-project-uprise-delivering-president-trumps-agenda-unleash-american-nuclear)
also supports modernization of existing plants. Any real expansion would need project-specific
engineering, licensing, grid studies and regulatory review.
