# User guide

The [walkthrough](guide/walkthrough.webm) shows how to inspect Kőris District Heating Station
in about half a minute, without sound. All facilities, sizes and failure probabilities in
koowayy are invented.

## Sign in

Enter your username and password. The administrator of the installation creates the accounts.

![Sign-in page](guide/login.png)

## Choose a facility

The demo has two cards. Choose **Open facility** on **Mátra & Harbor City** for the
whole electricity network, or on **Kőris District Heating Station** for its seven systems.
The shared card counts both inventories together, with 12,035 assemblies and 258,906 parts.

![Facilities showing the combined network and Kőris](guide/facilities.png)

Choose **Mátra** or **Harbor City** above the tree. If the tree is hidden, select
**Assemblies** first. The camera moves to that site and the tree lists its equipment or districts.
**Overview** returns to the whole network. You can also pick a tower or generating unit
directly in the overview. The tree follows your selection. On small screens, use the arrow
next to **City demand** to show the meters. Some earlier recordings show separate cards.

![Mátra and Harbor City connected by the power grid in one viewer](guide/matra-harbor.png)

## Look around

![Overview of the station](guide/overview.png)

| Input                      | Effect                                     |
| -------------------------- | ------------------------------------------ |
| Drag with the left button  | Turn the view                              |
| Drag with the right button | Move the view                              |
| Mouse wheel                | Zoom towards the pointer                   |
| Click, double click        | Select a part, or select it and move there |
| F, Home, Escape            | Go to the selection, overview, clear it    |

At Kőris, distant assemblies appear as boxes. At Mátra, the main structures stay visible. Their parts appear when you come closer. The number
at the bottom left tells how many parts are drawn.

## Follow simulated electricity generation

Open **Mátra & Harbor City** and use the switch in **Energy flow**. The ten fictional
units each supply up to 2 GW. Follow the moving markers from the generators to the grid or read
the diagram in the panel. On smaller screens, select **Energy flow** to expand the diagram.
The compact panel shows live output while power is flowing. Reduced motion keeps the paths still.

**Net output** takes four seconds to reach 20 GW from zero. Switching off brings it back to zero.
**Session energy** in GWh includes both ramps. Collapsing the panel keeps the simulation running.
Switching between Mátra and Harbor City preserves the clock and settings. Leaving the
explorer resets the simulation. All controls run locally and represent an illustrative animation.

[Watch generation start and stop](guide/matra.webm).

![Mátra at 20 GW with the ten generators feeding the grid](guide/matra-generation.png)

[See the compact controls on a phone](guide/matra-narrow.png). Use two fingers to zoom in
on one of the ten generating units.

### Follow the energy to the data centre

The controls below the 3D view show the plant, grid, data centre and Harbor City.
The **Nuclear plant** switch starts generation and shows the network. Choose **Plant** or
**City** to change the active site. **Grid** and **Data centre** move the camera to those
connections. **Whole network** brings both sites back into view.

- Plant output equals line losses plus the power supplied to the towns, data centre and city.
  The losses grow with the square of the power and reach 0.60 GW at 20 GW.
- **Workload** changes how much the data centre consumes, from 1.5 GW when idle to about 5 GW.
  One sixth goes to cooling. Turn it off to free up electricity for the towns and city.
- Switching off the grid ramps down the plant. Starting the plant connects the grid again.

![The plant supplies the towns, data centre and Harbor City](guide/energy-network.png)

## Inspect Harbor City

[Watch the heatwave and reserve demonstration](guide/harbor-tour.webm).

Choose **City** in the network controls and follow the illuminated routes from the
river intake across the two banks while the plant is running.

![Harbor City and its waterfront feeders](guide/harbor-city.png)

- Open **City demand**. Select **Sectors** for the nine load groups, or **Districts** to
  visit a particular neighbourhood. **What uses electricity?** lists the equipment behind the loads.
- Select **Crown Square** and expand block 5 to find Crown Exchange. Use **Focus** or the
  mouse wheel to see window bands and roof fittings. Expand a district substation to inspect
  a mounting plate, washer or individual bolt.
- Choose **Heatwave**, **16:00** and **100%** electrification. Leave **Demand response** off.
  With the plant running, press **Use base only**, then **Enable reserve**. Watch the shortfall
  appear and clear as the additional generation comes online. **Demand response** allows
  flexible customers to put off some consumption.
- Return with **Plant**. Violet traces show the extra power from the modular units.
  Expand **Grid export and transformers** and **Modular generation annex** to inspect them.

[See the same hour with only the original 20 GW plant](guide/harbor-shortfall.png).

![Heatwave demand and supply with automatic reserve](guide/harbor-demand.png)

![One of the sixteen modules feeding the shared bus](guide/harbor-module.png)

The [energy notes](../../docs/harbor-energy.md) explain the city scale, sessions, capacity
and research behind the simulated upgrades.

## Find an assembly

The list on the left contains the systems and their assemblies. The arrow opens a level, a click on
the name selects the assembly and moves the camera there. Assemblies with the same name also show
their code. In the list, the arrow keys move and open levels, and Enter selects.

## Identify a part

Point at a part to see its code, name and failure probability.

![A pump casing under the pointer](guide/hover.png)

Click it to keep it selected. The panel on the right shows its material, size, weight and assembly.
"Catalogue default" means that the probability comes from the catalogue. "Part override" marks
a value of its own. The address of the page contains the selection, so you can share it as a link.

Mátra (`MNP-001`) and Harbor City (`HBC-001`) keep separate `/plants/{id}` addresses.
Copy the full address including `?part=…` or `?assembly=…`. Existing bookmarks and
catalogue links open the shared viewer with the correct site and selection.

![The selected pump casing](guide/part.png)

## Use the catalogue

The catalogue lists each component once, however often it is installed. Search by name or code, or
filter by category and material. Drag the preview to turn the component.

![The impeller in the catalogue](guide/catalogue.png)

**Occurrences** lists every place where the component is installed. Each one opens in 3D:

![The spare impeller on the maintenance bench](guide/occurrence.png)

## On a phone

Drag with one finger to turn the view, and use two fingers to move and zoom. Panels appear above or
below the view.

![Component details on a phone](guide/phone.png)

## If something does not work

- **"The 3D view is not available":** the browser has no WebGL 2 or it is switched off. The assembly
  list and the catalogue still work.
- **The picture becomes less sharp while it moves:** the graphics card is slow. It becomes sharp again
  when the movement ends.
- **You are asked to sign in again:** the session ended after a while without use.
