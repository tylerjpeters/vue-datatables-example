<template>
    <ThemeSwitcher />
    <div class="card">
        <DataTable v-model:filters="filters" v-model:expandedRows="expandedRows" :value="customers" paginator showGridlines :rows="10" dataKey="id"
                filterDisplay="menu" :loading="loading" :globalFilterFields="['name', 'country.name', 'representative.name', 'balance', 'status']"
                @rowExpand="onRowExpand" @rowCollapse="onRowCollapse">
            <template #header>
                <div class="flex justify-between items-center gap-2">
                    <div class="flex items-center gap-2">
                        <Button type="button" icon="pi pi-filter-slash" label="Clear" variant="outlined" @click="clearFilter()" />
                        <IconField>
                            <InputIcon>
                                <i class="pi pi-search" />
                            </InputIcon>
                            <InputText v-model="filters['global'].value" placeholder="Keyword Search" />
                        </IconField>
                    </div>
                    <div class="flex flex-wrap justify-end items-center gap-2">
                        <MultiSelect v-model="visibleColumns" :options="allColumns" optionLabel="label" optionValue="key" placeholder="Columns" display="chip" class="w-60"
                                     :maxSelectedLabels="2" :showToggleAll="false" />
                        <Button variant="text" icon="pi pi-plus" label="Expand All" @click="expandAll" />
                        <Button variant="text" icon="pi pi-minus" label="Collapse All" @click="collapseAll" />
                    </div>
                </div>
            </template>
            <template #empty> No customers found. </template>
            <template #loading> Loading customers data. Please wait. </template>
            <Column expander style="width: 5rem" />
            <Column v-if="isColVisible('name')" field="name" header="Name" style="min-width: 12rem">
                <template #body="{ data }">
                    {{ data.name }}
                </template>
                <template #filter="{ filterModel }">
                    <InputText v-model="filterModel.value" type="text" placeholder="Search by name" />
                </template>
            </Column>
            <Column v-if="isColVisible('country')" header="Country" filterField="country.name" style="min-width: 12rem">
                <template #body="{ data }">
                    <div class="flex items-center gap-2">
                        <img alt="flag" src="https://primefaces.org/cdn/primevue/images/flag/flag_placeholder.png" :class="`flag flag-${data.country.code}`" style="width: 24px" />
                        <span>{{ data.country.name }}</span>
                    </div>
                </template>
                <template #filter="{ filterModel }">
                    <InputText v-model="filterModel.value" type="text" placeholder="Search by country" />
                </template>
                <template #filterclear="{ filterCallback }">
                    <Button type="button" icon="pi pi-times" @click="filterCallback()" severity="secondary"></Button>
                </template>
                <template #filterapply="{ filterCallback }">
                    <Button type="button" icon="pi pi-check" @click="filterCallback()" severity="success"></Button>
                </template>
                <template #filterfooter>
                    <div class="px-4 pt-0 pb-4 text-center">Customized Buttons</div>
                </template>
            </Column>
            <Column v-if="isColVisible('representative')" header="Agent" filterField="representative" :showFilterMatchModes="false" :filterMenuStyle="{ width: '14rem' }" style="min-width: 14rem">
                <template #body="{ data }">
                    <div class="flex items-center gap-2">
                        <img :alt="data.representative.name" :src="`https://primefaces.org/cdn/primevue/images/avatar/${data.representative.image}`" style="width: 32px" />
                        <span>{{ data.representative.name }}</span>
                    </div>
                </template>
                <template #filter="{ filterModel }">
                    <MultiSelect v-model="filterModel.value" :options="representatives" optionLabel="name" placeholder="Any">
                        <template #option="slotProps">
                            <div class="flex items-center gap-2">
                                <img :alt="slotProps.option.name" :src="`https://primefaces.org/cdn/primevue/images/avatar/${slotProps.option.image}`" style="width: 32px" />
                                <span>{{ slotProps.option.name }}</span>
                            </div>
                        </template>
                    </MultiSelect>
                </template>
            </Column>
            <Column v-if="isColVisible('date')" header="Date" filterField="date" dataType="date" style="min-width: 10rem">
                <template #body="{ data }">
                    {{ formatDate(data.date) }}
                </template>
                <template #filter="{ filterModel }">
                    <DatePicker v-model="filterModel.value" dateFormat="mm/dd/yy" placeholder="mm/dd/yyyy" />
                </template>
            </Column>
            <Column v-if="isColVisible('balance')" header="Balance" filterField="balance" dataType="numeric" style="min-width: 10rem">
                <template #body="{ data }">
                    {{ formatCurrency(data.balance) }}
                </template>
                <template #filter="{ filterModel }">
                    <InputNumber v-model="filterModel.value" mode="currency" currency="USD" locale="en-US" />
                </template>
            </Column>
            <Column v-if="isColVisible('status')" header="Status" field="status" :filterMenuStyle="{ width: '14rem' }" style="min-width: 12rem">
                <template #body="{ data }">
                    <Tag :value="data.status" :severity="getSeverity(data.status)" />
                </template>
                <template #filter="{ filterModel }">
                    <Select v-model="filterModel.value" :options="statuses" placeholder="Select One" showClear>
                        <template #option="slotProps">
                            <Tag :value="slotProps.option" :severity="getSeverity(slotProps.option)" />
                        </template>
                    </Select>
                </template>
            </Column>
            <Column v-if="isColVisible('activity')" field="activity" header="Activity" :showFilterMatchModes="false" style="min-width: 12rem">
                <template #body="{ data }">
                    <ProgressBar :value="data.activity" :showValue="false" style="height: 6px"></ProgressBar>
                </template>
                <template #filter="{ filterModel }">
                    <Slider v-model="filterModel.value" range class="m-4"></Slider>
                    <div class="flex items-center justify-between px-2">
                        <span>{{ filterModel.value ? filterModel.value[0] : 0 }}</span>
                        <span>{{ filterModel.value ? filterModel.value[1] : 100 }}</span>
                    </div>
                </template>
            </Column>
            <Column v-if="isColVisible('verified')" field="verified" header="Verified" dataType="boolean" bodyClass="text-center" style="min-width: 8rem">
                <template #body="{ data }">
                    <i class="pi" :class="{ 'pi-check-circle text-green-500 ': data.verified, 'pi-times-circle text-red-500': !data.verified }"></i>
                </template>
                <template #filter="{ filterModel }">
                    <label for="verified-filter" class="font-bold"> Verified </label>
                    <Checkbox v-model="filterModel.value" :indeterminate="filterModel.value === null" binary inputId="verified-filter" />
                </template>
            </Column>

            <template #expansion="{ data }">
                <div class="p-4">
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div class="flex items-center gap-3">
                            <img :alt="data.representative.name" :src="`https://primefaces.org/cdn/primevue/images/avatar/${data.representative.image}`" class="shadow-lg" width="48" />
                            <div>
                                <div class="font-medium">{{ data.representative.name }}</div>
                                <small class="text-muted-color">Representative</small>
                            </div>
                        </div>
                        <div class="flex items-center gap-2">
                            <img alt="flag" src="https://primefaces.org/cdn/primevue/images/flag/flag_placeholder.png" :class="`flag flag-${data.country.code}`" style="width: 24px" />
                            <div>
                                <div class="font-medium">{{ data.country.name }}</div>
                                <small class="text-muted-color">Country</small>
                            </div>
                        </div>
                        <div>
                            <div class="font-medium">{{ formatDate(data.date) }}</div>
                            <small class="text-muted-color">Date</small>
                        </div>
                        <div>
                            <Tag :value="data.status" :severity="getSeverity(data.status)" />
                            <small class="ml-2 text-muted-color">Status</small>
                        </div>
                        <div>
                            <div class="font-medium">{{ formatCurrency(data.balance) }}</div>
                            <small class="text-muted-color">Balance</small>
                        </div>
                        <div class="flex items-center gap-2">
                            <i class="pi" :class="{ 'pi-check-circle text-green-500 ': data.verified, 'pi-times-circle text-red-500': !data.verified }"></i>
                            <small class="text-muted-color">Verified</small>
                        </div>
                        <div class="col-span-1 md:col-span-2">
                            <ProgressBar :value="data.activity" :showValue="true" />
                            <small class="text-muted-color">Activity</small>
                        </div>
                        <!-- Network Diagram -->
                        <div class="col-span-1 md:col-span-2">
                            <div class="mt-4">
                                <div class="text-sm font-medium mb-2">Relationships</div>
                                <NetworkGraph :customer="data" :all-customers="customers" />
                            </div>
                        </div>
                        <!-- JSON Source Block -->
                        <div class="col-span-1 md:col-span-2">
                            <div class="mt-4">
                                <button type="button" class="flex items-center gap-2 text-sm font-medium mb-2 hover:underline"
                                        @click="toggleJson(data.id)">
                                    <i class="pi" :class="jsonExpanded[data.id] ? 'pi-chevron-down' : 'pi-chevron-right'"></i>
                                    <span>Source (JSON)</span>
                                    <span v-if="!jsonExpanded[data.id]" class="text-muted-color font-normal">(collapsed)</span>
                                </button>
                                <transition name="p-toggleable-content">
                                    <pre v-if="jsonExpanded[data.id]"
                                         class="p-3 bg-surface-100 dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded overflow-auto text-xs whitespace-pre-wrap">
                                        <code>{{ JSON.stringify(data, null, 2) }}</code>
                                    </pre>
                                </transition>
                            </div>
                        </div>
                    </div>
                </div>
            </template>
        </DataTable>
    </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue';
import NetworkGraph from '@/components/NetworkGraph.vue';
import { CustomerService } from '@/service/CustomerService';
import { adaptCustomers, DefaultColumns, getDefaultVisibleColumns, type TableCustomer } from '@/service/TableDataAdapter';
import { FilterMatchMode, FilterOperator } from '@primevue/core/api';

const customers = ref<TableCustomer[]>([]);
const expandedRows = ref<any[] | { [key: string]: boolean }>([]);
const filters = ref();
const representatives = ref([
    { name: 'Amy Elsner', image: 'amyelsner.png' },
    { name: 'Anna Fali', image: 'annafali.png' },
    { name: 'Asiya Javayant', image: 'asiyajavayant.png' },
    { name: 'Bernardo Dominic', image: 'bernardodominic.png' },
    { name: 'Elwin Sharvill', image: 'elwinsharvill.png' },
    { name: 'Ioni Bowcher', image: 'ionibowcher.png' },
    { name: 'Ivan Magalhaes', image: 'ivanmagalhaes.png' },
    { name: 'Onyama Limba', image: 'onyamalimba.png' },
    { name: 'Stephen Shaw', image: 'stephenshaw.png' },
    { name: 'XuXue Feng', image: 'xuxuefeng.png' }
]);
const statuses = ref(['unqualified', 'qualified', 'new', 'negotiation', 'renewal', 'proposal']);
const loading = ref(true);

// Per-row JSON expansion state (collapsed by default)
const jsonExpanded = ref<Record<string | number, boolean>>({});
const toggleJson = (id: string | number) => {
    jsonExpanded.value[id] = !jsonExpanded.value[id];
    // Force reactivity for property addition
    jsonExpanded.value = { ...jsonExpanded.value };
};

// Column visibility via adapter registry
const allColumns = DefaultColumns;
const defaultVisibleColumns = getDefaultVisibleColumns();
const visibleColumns = ref<string[]>(JSON.parse(localStorage.getItem('visibleColumns') || 'null') || [...defaultVisibleColumns]);
const isColVisible = (key: string) => visibleColumns.value.includes(key);

// Persist and optionally react to column visibility changes
watch(visibleColumns, (cols) => {
    localStorage.setItem('visibleColumns', JSON.stringify(cols));
    // no destructive behavior; filters remain unless desired to clear
});

onMounted(() => {
    CustomerService.getCustomersMedium().then((data: any[]) => {
        // Normalize incoming JSON to our table shape via the adapter layer
        const normalized = adaptCustomers(getCustomers(data));
        customers.value = attachNetwork(normalized as any);
        loading.value = false;
    });
});


const initFilters = () => {
    filters.value = {
        global: { value: null, matchMode: FilterMatchMode.CONTAINS },
        name: { operator: FilterOperator.AND, constraints: [{ value: null, matchMode: FilterMatchMode.STARTS_WITH }] },
        'country.name': { operator: FilterOperator.AND, constraints: [{ value: null, matchMode: FilterMatchMode.STARTS_WITH }] },
        representative: { value: null, matchMode: FilterMatchMode.IN },
        date: { operator: FilterOperator.AND, constraints: [{ value: null, matchMode: FilterMatchMode.DATE_IS }] },
        balance: { operator: FilterOperator.AND, constraints: [{ value: null, matchMode: FilterMatchMode.EQUALS }] },
        status: { operator: FilterOperator.OR, constraints: [{ value: null, matchMode: FilterMatchMode.EQUALS }] },
        activity: { value: [0, 100], matchMode: FilterMatchMode.BETWEEN },
        verified: { value: null, matchMode: FilterMatchMode.EQUALS }
    };
};

initFilters();

const formatDate = (value: Date) => {
    return value.toLocaleDateString('en-US', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
};
const formatCurrency = (value: number) => {
    return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
};
const clearFilter = () => {
    initFilters();
};
const getCustomers = (data: any[]) => {
    return [...(data || [])].map((d) => {
        d.date = new Date(d.date);
        return d;
    });
};

// Expand sample data with a richer, per-person unique directed network and metadata
const attachNetwork = (list: any[]) => {
    const indexById = new Map(list.map((c, i) => [c.id, i]));
    const n = list.length;

    // deterministic PRNG per seed
    const prng = (seed: number) => {
        let s = seed >>> 0;
        return () => {
            // xorshift32
            s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
            // to [0,1)
            return ((s >>> 0) % 1_000_000) / 1_000_000;
        };
    };

    const edgeTypes = ['mentors', 'reports_to', 'collaborates_with', 'meets_with', 'blocked_by'];

    // initialize base fields and unique profile per person
    for (const c of list) {
        if (!Array.isArray(c.relationsOut)) c.relationsOut = [];
        if (!Array.isArray(c.relationsIn)) c.relationsIn = [];
        if (!c.network) c.network = { edges: [] };
        if (!c.profile) {
            const rnd = prng(c.id);
            const roles = ['Engineer', 'Manager', 'Analyst', 'Consultant', 'Director'];
            const depts = ['R&D', 'Sales', 'Marketing', 'Finance', 'Support'];
            c.profile = {
                role: roles[Math.floor(rnd() * roles.length)],
                department: depts[Math.floor(rnd() * depts.length)],
                interests: ['ai', 'ml', 'dataviz', 'security', 'ops'].filter(() => rnd() > 0.5),
                riskScore: Math.round(rnd() * 100)
            };
        }
    }

    const pushEdge = (aId: number, bId: number, type?: string, weight?: number, since?: string, context?: string) => {
        const ai = indexById.get(aId);
        const bi = indexById.get(bId);
        if (ai == null || bi == null) return;
        const a = list[ai];
        const b = list[bi];
        if (!a.relationsOut.includes(bId)) a.relationsOut.push(bId);
        if (!b.relationsIn.includes(aId)) b.relationsIn.push(aId);
        const rnd = prng((aId * 73856093) ^ (bId * 19349663));
        const et = type ?? edgeTypes[Math.floor(rnd() * edgeTypes.length)];
        const wt = weight ?? Math.max(1, Math.round(rnd() * 5));
        const yr = 2015 + Math.floor(rnd() * 10);
        const mo = 1 + Math.floor(rnd() * 12);
        const da = 1 + Math.floor(rnd() * 28);
        const sinceStr = since ?? `${yr}-${String(mo).padStart(2,'0')}-${String(da).padStart(2,'0')}`;
        const ctx = context ?? (['project', 'deal', 'initiative', 'escalation'][Math.floor(rnd()*4)] + '-' + Math.floor(rnd()*1000));
        // store a richer edge object on source node's network
        a.network.edges.push({ sourceId: aId, targetId: bId, type: et, weight: wt, since: sinceStr, context: ctx });
    };

    // Build per-person unique ego edges
    for (let i = 0; i < n; i++) {
        const center = list[i];
        const rnd = prng(center.id * 2654435761);
        // choose 3-6 distinct neighbors biased by department/status
        const neighborCount = 3 + Math.floor(rnd() * 4);
        const candidates = list.filter((x) => x.id !== center.id);
        // shuffle deterministically
        for (let j = candidates.length - 1; j > 0; j--) {
            const k = Math.floor(rnd() * (j + 1));
            const tmp = candidates[j];
            candidates[j] = candidates[k];
            candidates[k] = tmp;
        }
        const picked = candidates.slice(0, neighborCount);
        for (const nb of picked) {
            // random direction and richness
            const dirOut = rnd() > 0.35; // mostly out edges
            const a = dirOut ? center.id : nb.id;
            const b = dirOut ? nb.id : center.id;
            pushEdge(a, b);
            // sometimes add reciprocal for collaboration feel
            if (rnd() > 0.7) pushEdge(b, a, 'collaborates_with');
        }
        // add 1-2 chain links between neighbors for more complexity
        for (let t = 0; t < Math.floor(rnd() * 3); t++) {
            const x = picked[Math.floor(rnd() * picked.length)];
            const y = picked[Math.floor(rnd() * picked.length)];
            if (x && y && x.id !== y.id) pushEdge(x.id, y.id);
        }
    }

    return list;
};
const getSeverity = (status: string) => {
    switch (status) {
        case 'unqualified':
            return 'danger';

        case 'qualified':
            return 'success';

        case 'new':
            return 'info';

        case 'negotiation':
            return 'warn';

        case 'renewal':
            return 'secondary';
    }
};

const onRowExpand = () => {
    // no-op hook; kept for parity with example and potential toast/logic
};
const onRowCollapse = () => {
    // When collapsing all rows, clear JSON expanded state for neatness
    jsonExpanded.value = {};
    // no-op hook; kept for parity with example and potential toast/logic
};
const expandAll = () => {
    // Use object format keyed by dataKey (id) for better performance and stability
    expandedRows.value = customers.value.reduce((acc: Record<string, boolean>, c: any) => {
        acc[c.id] = true;
        return acc;
    }, {} as Record<string, boolean>);
};
const collapseAll = () => {
    expandedRows.value = [];
};
</script>
