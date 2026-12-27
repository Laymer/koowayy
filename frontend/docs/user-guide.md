# User guide

The [walkthrough](guide/walkthrough.webm) shows how to inspect Kőris District Heating Station
in about half a minute, without sound. All facilities, sizes and failure probabilities in
koowayy are invented.

## Sign in

Enter your username and password. The administrator of the installation creates the accounts.

![Sign-in page](guide/login.png)

## Choose a facility

Each card shows how many assemblies and parts a facility has. **Open facility** shows it in 3D.

![List of facilities](guide/facilities.png)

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

Open **Mátra Nuclear Power Station** and use the switch in **Energy flow**. The ten fictional
units each supply up to 2 GW. Follow the moving markers from the generators to the grid or read
the diagram in the panel. On smaller screens, select **Energy flow** to expand the diagram.
The compact panel shows live output while power is flowing. Reduced motion keeps the paths still.

**Net output** takes four seconds to reach 20 GW from zero. Switching off brings it back to zero.
**Session energy** in GWh includes both ramps. Collapsing the panel keeps the simulation running.
Leaving the explorer resets it. All controls run locally and represent an illustrative animation.

[Watch generation start and stop](guide/matra.webm).

![Mátra at 20 GW with the ten generators feeding the grid](guide/matra-generation.png)

[See the compact controls on a phone](guide/matra-narrow.png). Use two fingers to zoom in
on one of the ten generating units.

### Follow the energy to the data centre

The strip below the 3D view shows the fictional network from left to right: the plant, the power grid
and a data centre. Its first switch starts the plant and moves the camera back until everything is
visible. **Whole network**, **Plant**, **Grid** and **Data centre** move the camera to each site.

- The plant's output always equals the line losses, the data centre and the towns together. Losses
  grow with the square of the power and reach 0.60 GW at 20 GW.
- Switch the data centre off and the towns receive its share. More of their windows light up.
- **Workload** changes how much the data centre consumes, from 1.5 GW when idle to about 5 GW. One
  sixth of it is for cooling.
- Switching the grid off ramps the plant down, because it has nowhere to send its power. Starting the
  plant connects the grid again.

![The plant supplies the grid, the towns and the data centre](guide/energy-network.png)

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
