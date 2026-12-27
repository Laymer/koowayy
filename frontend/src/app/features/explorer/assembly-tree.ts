import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Assembly } from '../../core/contracts/api';
import { formatNumber } from '../../shared/format/format';
import { RequestError } from '../../shared/request-error/request-error';
import { toError } from '../../shared/to-error';
import { AssemblyDirectory } from './assembly-directory';

interface Row {
  readonly assembly: Assembly;
  readonly level: number;
  readonly expanded: boolean;
  /** Set only if the name does not tell the assembly apart from its siblings. */
  readonly code: string | null;
}

/** Systems and assemblies of a facility. Follows the ARIA tree pattern, with lazy children. */
@Component({
  selector: 'kw-assembly-tree',
  imports: [RequestError],
  templateUrl: './assembly-tree.html',
  styleUrl: './assembly-tree.css',
})
export class AssemblyTree {
  readonly plantId = input.required<string>();
  /** Path to the selected assembly, starting with its system. It is expanded automatically. */
  readonly path = input<readonly string[]>([]);

  readonly selected = output<Assembly>();
  /** The assembly under the pointer. */
  readonly previewed = output<Assembly | null>();

  private readonly directory = inject(AssemblyDirectory);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Loaded children by parent. The key of the systems is an empty string. */
  private readonly children = signal<ReadonlyMap<string, readonly Assembly[]>>(new Map());
  private readonly expanded = signal<ReadonlySet<string>>(new Set());
  private readonly focusedId = signal<string | null>(null);

  protected readonly error = signal<Error | null>(null);
  protected readonly loaded = computed(() => this.children().has(''));
  protected readonly selectedId = computed(() => this.path().at(-1) ?? null);
  protected readonly rows = computed(() => this.visibleRows('', 1));
  /** The only row in the tab order. */
  protected readonly tabStop = computed(() => {
    const rows = this.rows();
    const isVisible = (id: string | null) => rows.some(({ assembly }) => assembly.id === id);
    if (isVisible(this.focusedId())) return this.focusedId();
    if (isVisible(this.selectedId())) return this.selectedId();
    return rows[0]?.assembly.id ?? null;
  });
  protected readonly formatNumber = formatNumber;

  constructor() {
    effect(() => {
      this.plantId();
      untracked(() => {
        this.children.set(new Map());
        this.expanded.set(new Set());
        this.error.set(null);
        this.focusedId.set(null);
        void this.load(null);
      });
    });
    effect(() => {
      const ancestors = this.path().slice(0, -1);
      untracked(() => {
        ancestors.forEach((id) => {
          this.expand(id);
        });
      });
    });
  }

  protected retry(): void {
    this.error.set(null);
    void this.load(null);
    this.expanded().forEach((id) => void this.load(id));
  }

  /** A click on the arrow only opens or closes the row. */
  protected onClick(event: Event, { assembly, expanded }: Row): void {
    const onToggle = event.target instanceof Element && event.target.matches('.toggle');
    if (!onToggle) this.selected.emit(assembly);
    else if (expanded) this.collapse(assembly.id);
    else this.expand(assembly.id);
  }

  protected onKeydown(event: KeyboardEvent, row: Row): void {
    const rows = this.rows();
    const index = rows.indexOf(row);
    const { assembly, expanded, level } = row;
    switch (event.key) {
      case 'ArrowDown':
        this.focus(rows[index + 1]);
        break;
      case 'ArrowUp':
        this.focus(rows[index - 1]);
        break;
      case 'Home':
        this.focus(rows[0]);
        break;
      case 'End':
        this.focus(rows.at(-1));
        break;
      case 'ArrowRight':
        if (expanded) this.focus(rows[index + 1]);
        else this.expand(assembly.id);
        break;
      case 'ArrowLeft':
        if (expanded) this.collapse(assembly.id);
        else
          this.focus(
            rows
              .slice(0, index)
              .reverse()
              .find((other) => other.level < level),
          );
        break;
      case 'Enter':
      case ' ':
        this.selected.emit(assembly);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation(); // Home also has a meaning in the 3D view.
  }

  protected onFocus({ assembly }: Row): void {
    this.focusedId.set(assembly.id);
  }

  private visibleRows(parentId: string, level: number): Row[] {
    const siblings = this.children().get(parentId) ?? [];
    return siblings.flatMap((assembly) => {
      const expanded = this.expanded().has(assembly.id) && assembly.directChildCount > 0;
      const ambiguous = siblings.some(
        (other) => other !== assembly && other.name === assembly.name,
      );
      return [
        { assembly, level, expanded, code: ambiguous ? assembly.code : null },
        ...(expanded ? this.visibleRows(assembly.id, level + 1) : []),
      ];
    });
  }

  private expand(id: string): void {
    this.expanded.update((expanded) => new Set(expanded).add(id));
    void this.load(id);
  }

  private collapse(id: string): void {
    this.expanded.update((expanded) => new Set([...expanded].filter((other) => other !== id)));
  }

  private focus(row: Row | undefined): void {
    if (!row) return;
    this.host.nativeElement.querySelector<HTMLElement>(`[data-id="${row.assembly.id}"]`)?.focus();
  }

  private async load(parentId: string | null): Promise<void> {
    const plantId = this.plantId();
    try {
      const children = await this.directory.childrenOf(plantId, parentId);
      if (plantId !== this.plantId()) return;
      this.children.update((all) => new Map(all).set(parentId ?? '', children));
    } catch (error) {
      if (plantId === this.plantId()) this.error.set(toError(error));
    }
  }
}
