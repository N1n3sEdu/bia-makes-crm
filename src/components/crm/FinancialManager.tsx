"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Download,
  Globe,
  Instagram,
  Facebook,
  MessageCircle,
  ShoppingBag,
  Store,
  Clock,
  Pencil,
  Check,
  X,
} from "lucide-react";
import {
  ChannelType,
  FinancialMetric,
  MarketplaceChannel,
  Order,
  OrderStatus,
  Product,
} from "@/types";
import {
  formatCurrency,
  formatDate,
  resolveOrderCompanyShippingCost,
} from "@/lib/utils";
import { useBiaMakes } from "@/context/BiaMakesContext";

interface FinancialManagerProps {
  financial: FinancialMetric;
  channels: MarketplaceChannel[];
  orders?: Order[];
}

type PeriodType = "today" | "7days" | "current" | "12months" | "all";
type ExtractFilterType = "all" | "confirmed" | "pending" | "refunded";

const MONTHLY_OPEX_STORAGE_KEY = "biamakes_monthly_opex_v1";

const CONFIRMED_STATUSES: OrderStatus[] = [
  "PAGO",
  "SEPARACAO",
  "ENVIADO",
  "CONCLUIDO",
];

const REFUNDED_STATUSES: OrderStatus[] = ["DEVOLUCAO", "CANCELADO"];

const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDENTE: "Aguardando pagto",
  PAGO: "Pago (No caixa)",
  SEPARACAO: "Em separação",
  ENVIADO: "Enviado",
  CONCLUIDO: "Concluído",
  DEVOLUCAO: "Devolvido",
  CANCELADO: "Cancelado",
};

const CHANNEL_DEFAULTS: Record<
  string,
  { label: string; color: string; feePct: number }
> = {
  SITE: {
    label: "Site Bia Makes (Loja Oficial)",
    color: "#7A3F51",
    feePct: 0,
  },
  INSTAGRAM: {
    label: "Instagram Shopping / Direct",
    color: "#E1306C",
    feePct: 3.5,
  },
  FACEBOOK: {
    label: "Facebook Loja / Meta",
    color: "#1877F2",
    feePct: 3.5,
  },
  WHATSAPP: {
    label: "WhatsApp Vendas VIP",
    color: "#25D366",
    feePct: 0,
  },
  MERCADO_LIVRE: {
    label: "Mercado Livre",
    color: "#D97706",
    feePct: 16.0,
  },
  SHOPEE: {
    label: "Shopee",
    color: "#EA580C",
    feePct: 14.0,
  },
  AMAZON: {
    label: "Amazon Brasil",
    color: "#0284C7",
    feePct: 15.0,
  },
  TIKTOK: {
    label: "TikTok Shop",
    color: "#E11D48",
    feePct: 10.0,
  },
  SHEIN: {
    label: "Shein Marketplace",
    color: "#6B7280",
    feePct: 12.0,
  },
  BALCAO: {
    label: "Balcão / Loja Física",
    color: "#9C5B6F",
    feePct: 0,
  },
};

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getChannelDisplayName(
  code: string,
  channels: MarketplaceChannel[]
): string {
  const found = channels.find((c) => c.code === code);
  if (found) return found.name;
  return CHANNEL_DEFAULTS[code]?.label || code;
}

function getChannelColor(code: string, channels: MarketplaceChannel[]): string {
  const found = channels.find((c) => c.code === code);
  if (found && found.color) return found.color;
  return CHANNEL_DEFAULTS[code]?.color || "#7A3F51";
}

function renderChannelIcon(code: string) {
  switch (code) {
    case "SITE":
      return <Globe className="w-4 h-4 text-[#7A3F51] shrink-0" />;
    case "INSTAGRAM":
      return <Instagram className="w-4 h-4 text-[#E1306C] shrink-0" />;
    case "FACEBOOK":
      return <Facebook className="w-4 h-4 text-[#1877F2] shrink-0" />;
    case "WHATSAPP":
      return <MessageCircle className="w-4 h-4 text-[#25D366] shrink-0" />;
    case "BALCAO":
      return <Store className="w-4 h-4 text-[#9C5B6F] shrink-0" />;
    default:
      return <ShoppingBag className="w-4 h-4 text-[#C69A76] shrink-0" />;
  }
}

function isOrderInPeriod(
  orderDateIso: string,
  period: PeriodType,
  now: Date
): boolean {
  if (period === "all") return true;
  const d = new Date(orderDateIso);
  if (isNaN(d.getTime())) return false;

  if (period === "today") {
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }

  if (period === "7days") {
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return d >= sevenDaysAgo;
  }

  if (period === "current") {
    return (
      d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
    );
  }

  if (period === "12months") {
    const twelveMonthsAgo = new Date(
      now.getFullYear(),
      now.getMonth() - 11,
      1
    );
    return d >= twelveMonthsAgo;
  }

  return true;
}

function computeOrderBreakdown(
  order: Order,
  products: Product[],
  channelFeeMap: Record<string, number>
) {
  const feePct =
    channelFeeMap[order.channel] ??
    CHANNEL_DEFAULTS[order.channel]?.feePct ??
    0;
  const channelFee = roundCurrency(order.totalAmount * (feePct / 100));

  let cmv = 0;
  order.items.forEach((item) => {
    const prod = products.find(
      (p) =>
        p.id === item.productId ||
        p.sku === item.sku ||
        p.variations?.some((v) => v.sku === item.sku)
    );
    const unitCost =
      prod && typeof prod.costPrice === "number"
        ? prod.costPrice
        : roundCurrency(item.price * 0.38);
    cmv += unitCost * item.quantity;
  });
  cmv = roundCurrency(cmv);
  const shippingCost = resolveOrderCompanyShippingCost(order);

  const totalOrderCosts = roundCurrency(cmv + channelFee + shippingCost);
  const orderProfit = roundCurrency(order.totalAmount - totalOrderCosts);

  return {
    cmv,
    channelFee,
    shippingCost,
    totalOrderCosts,
    orderProfit,
  };
}

export function FinancialManager({
  financial,
  channels,
  orders: propOrders,
}: FinancialManagerProps) {
  const { products, orders: ctxOrders, setCrmActiveTab } = useBiaMakes();
  const orders = propOrders !== undefined ? propOrders : ctxOrders;

  const [selectedPeriod, setSelectedPeriod] = useState<PeriodType>("current");
  const [extractFilter, setExtractFilter] = useState<ExtractFilterType>("all");
  const [showZeroChannels, setShowZeroChannels] = useState(false);
  const [hoveredMonthIndex, setHoveredMonthIndex] = useState<number | null>(
    null
  );

  // Gastos Fixos Operacionais editáveis persistidos no localStorage
  const [monthlyOpex, setMonthlyOpex] = useState<number>(0);
  const [isEditingOpex, setIsEditingOpex] = useState(false);
  const [opexDraft, setOpexDraft] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MONTHLY_OPEX_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0) {
          setMonthlyOpex(parsed);
        }
      } else if (financial.operatingExpenses > 0) {
        setMonthlyOpex(financial.operatingExpenses);
      }
    } catch {
      // Ignora erro de localStorage
    }
  }, [financial.operatingExpenses]);

  const handleOpenEditOpex = () => {
    setOpexDraft(monthlyOpex > 0 ? String(monthlyOpex) : "");
    setIsEditingOpex(true);
  };

  const handleSaveOpex = () => {
    const raw = opexDraft.trim();
    const normalized = raw.includes(",")
      ? raw.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "")
      : raw.replace(/[^\d.]/g, "");
    const parsed = Number(normalized);
    const validValue =
      Number.isFinite(parsed) && parsed >= 0 ? roundCurrency(parsed) : 0;
    setMonthlyOpex(validValue);
    try {
      localStorage.setItem(MONTHLY_OPEX_STORAGE_KEY, String(validValue));
    } catch {
      // Ignora erro de gravação
    }
    setIsEditingOpex(false);
  };

  const channelFeeMap = useMemo(() => {
    const map: Record<string, number> = {};
    channels.forEach((c) => {
      map[c.code] = typeof c.feePercentage === "number" ? c.feePercentage : 0;
    });
    return map;
  }, [channels]);

  // Resumo Financeiro Consolidado Reativo ao Período
  const summary = useMemo(() => {
    const now = new Date();
    const periodOrders = orders.filter((o) =>
      isOrderInPeriod(o.createdAt, selectedPeriod, now)
    );

    const confirmedOrders = periodOrders.filter((o) =>
      CONFIRMED_STATUSES.includes(o.status)
    );
    const pendingOrders = periodOrders.filter((o) => o.status === "PENDENTE");
    const refundedOrders = periodOrders.filter((o) =>
      REFUNDED_STATUSES.includes(o.status)
    );

    const allPendingCount = orders.filter((o) => o.status === "PENDENTE").length;
    const allPendingTotal = roundCurrency(
      orders
        .filter((o) => o.status === "PENDENTE")
        .reduce((acc, o) => acc + o.totalAmount, 0)
    );

    let gross = 0;
    let totalCmv = 0;
    let totalFees = 0;
    let totalShippingCost = 0;
    let freeShippingSubsidizedCount = 0;
    let subsidizedFreeShippingTotal = 0;

    const orderBreakdowns = new Map<
      string,
      ReturnType<typeof computeOrderBreakdown>
    >();

    periodOrders.forEach((o) => {
      orderBreakdowns.set(
        o.id,
        computeOrderBreakdown(o, products, channelFeeMap)
      );
    });

    confirmedOrders.forEach((o) => {
      const b = orderBreakdowns.get(o.id)!;
      gross += o.totalAmount;
      totalCmv += b.cmv;
      totalFees += b.channelFee;
      totalShippingCost += b.shippingCost;
      const customerShip =
        typeof o.shippingAmount === "number" ? o.shippingAmount : 0;
      if (customerShip === 0 || o.isFreeShippingSubsidized) {
        freeShippingSubsidizedCount += 1;
        subsidizedFreeShippingTotal += b.shippingCost;
      }
    });

    gross = roundCurrency(gross);
    totalCmv = roundCurrency(totalCmv);
    totalFees = roundCurrency(totalFees);
    totalShippingCost = roundCurrency(totalShippingCost);
    subsidizedFreeShippingTotal = roundCurrency(subsidizedFreeShippingTotal);
    const averageShippingPerOrder =
      confirmedOrders.length > 0
        ? roundCurrency(totalShippingCost / confirmedOrders.length)
        : 0;

    let periodOpex = 0;
    if (monthlyOpex > 0) {
      if (selectedPeriod === "today") {
        periodOpex = roundCurrency(monthlyOpex / 30);
      } else if (selectedPeriod === "7days") {
        periodOpex = roundCurrency((monthlyOpex * 7) / 30);
      } else if (selectedPeriod === "12months") {
        periodOpex = roundCurrency(monthlyOpex * 12);
      } else {
        periodOpex = roundCurrency(monthlyOpex);
      }
    }

    const contributionMargin = roundCurrency(
      gross - totalCmv - totalFees - totalShippingCost
    );
    const contributionPct =
      gross > 0 ? roundCurrency((contributionMargin / gross) * 100) : 0;

    const totalCosts = roundCurrency(
      totalCmv + totalFees + totalShippingCost + periodOpex
    );
    const netProfit = roundCurrency(gross - totalCosts);
    const marginPct = gross > 0 ? roundCurrency((netProfit / gross) * 100) : 0;
    const cmvPct = gross > 0 ? roundCurrency((totalCmv / gross) * 100) : 0;
    const feesPct = gross > 0 ? roundCurrency((totalFees / gross) * 100) : 0;
    const shippingPct =
      gross > 0 ? roundCurrency((totalShippingCost / gross) * 100) : 0;
    const opexPct = gross > 0 ? roundCurrency((periodOpex / gross) * 100) : 0;
    const costsPct = gross > 0 ? roundCurrency((totalCosts / gross) * 100) : 0;
    const ticketAverage =
      confirmedOrders.length > 0
        ? roundCurrency(gross / confirmedOrders.length)
        : 0;

    const pendingTotal = roundCurrency(
      pendingOrders.reduce((acc, o) => acc + o.totalAmount, 0)
    );
    const refundedTotal = roundCurrency(
      refundedOrders.reduce((acc, o) => acc + o.totalAmount, 0)
    );

    return {
      periodOrders,
      confirmedOrders,
      pendingOrders,
      refundedOrders,
      orderBreakdowns,
      gross,
      totalCmv,
      totalFees,
      totalShippingCost,
      averageShippingPerOrder,
      freeShippingSubsidizedCount,
      subsidizedFreeShippingTotal,
      contributionMargin,
      contributionPct,
      periodOpex,
      totalCosts,
      netProfit,
      marginPct,
      cmvPct,
      feesPct,
      shippingPct,
      opexPct,
      costsPct,
      ticketAverage,
      pendingTotal,
      refundedTotal,
      allPendingCount,
      allPendingTotal,
    };
  }, [orders, products, channelFeeMap, selectedPeriod, monthlyOpex]);

  // Breakdown por Canal (Origem das Vendas & Marketplaces)
  const channelBreakdown = useMemo(() => {
    const byChannel = new Map<
      string,
      {
        count: number;
        revenue: number;
        fees: number;
        cmv: number;
        profit: number;
      }
    >();

    summary.confirmedOrders.forEach((o) => {
      const b = summary.orderBreakdowns.get(o.id)!;
      const key = o.channel;
      const existing = byChannel.get(key) || {
        count: 0,
        revenue: 0,
        fees: 0,
        cmv: 0,
        profit: 0,
      };
      byChannel.set(key, {
        count: existing.count + 1,
        revenue: roundCurrency(existing.revenue + o.totalAmount),
        fees: roundCurrency(existing.fees + b.channelFee),
        cmv: roundCurrency(existing.cmv + b.cmv),
        profit: roundCurrency(existing.profit + b.orderProfit),
      });
    });

    const list: Array<{
      code: string;
      name: string;
      color: string;
      feePct: number;
      count: number;
      revenue: number;
      fees: number;
      cmv: number;
      profit: number;
      sharePct: number;
    }> = [];

    const knownKeys = new Set(channels.map((c) => c.code));
    Object.keys(CHANNEL_DEFAULTS).forEach((k) => knownKeys.add(k as ChannelType));

    knownKeys.forEach((code) => {
      const stats = byChannel.get(code) || {
        count: 0,
        revenue: 0,
        fees: 0,
        cmv: 0,
        profit: 0,
      };
      const fee =
        channelFeeMap[code] ?? CHANNEL_DEFAULTS[code]?.feePct ?? 0;
      const name = getChannelDisplayName(code, channels);
      const color = getChannelColor(code, channels);

      list.push({
        code,
        name,
        color,
        feePct: fee,
        ...stats,
        sharePct:
          summary.gross > 0
            ? roundCurrency((stats.revenue / summary.gross) * 100)
            : 0,
      });
    });

    return list.sort((a, b) => b.revenue - a.revenue);
  }, [channels, channelFeeMap, summary]);

  const visibleChannels = useMemo(() => {
    const active = channelBreakdown.filter((c) => c.count > 0);
    if (showZeroChannels || active.length === 0) {
      return channelBreakdown;
    }
    return active;
  }, [channelBreakdown, showZeroChannels]);

  // Relatório Histórico de Desempenho dos Últimos 12 Meses
  const monthlyHistory = useMemo(() => {
    const now = new Date();
    const months: Array<{
      key: string;
      label: string;
      year: number;
      month: number;
      gross: number;
      cmv: number;
      fees: number;
      netProfit: number;
      ordersCount: number;
      marginPct: number;
    }> = [];

    const monthNames = [
      "Jan",
      "Fev",
      "Mar",
      "Abr",
      "Mai",
      "Jun",
      "Jul",
      "Ago",
      "Set",
      "Out",
      "Nov",
      "Dez",
    ];

    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const key = `${y}-${String(m + 1).padStart(2, "0")}`;
      const label = `${monthNames[m]}/${String(y).slice(2)}`;

      months.push({
        key,
        label,
        year: y,
        month: m,
        gross: 0,
        cmv: 0,
        fees: 0,
        netProfit: 0,
        ordersCount: 0,
        marginPct: 0,
      });
    }

    orders.forEach((o) => {
      if (!CONFIRMED_STATUSES.includes(o.status)) return;
      const od = new Date(o.createdAt);
      if (isNaN(od.getTime())) return;
      const oKey = `${od.getFullYear()}-${String(od.getMonth() + 1).padStart(2, "0")}`;
      const target = months.find((m) => m.key === oKey);
      if (target) {
        const b = computeOrderBreakdown(o, products, channelFeeMap);
        target.gross += o.totalAmount;
        target.cmv += b.cmv;
        target.fees += b.channelFee;
        target.netProfit += b.orderProfit;
        target.ordersCount += 1;
      }
    });

    months.forEach((m) => {
      m.gross = roundCurrency(m.gross);
      m.cmv = roundCurrency(m.cmv);
      m.fees = roundCurrency(m.fees);
      if (monthlyOpex > 0 && m.gross > 0) {
        m.netProfit = roundCurrency(m.netProfit - monthlyOpex);
      } else {
        m.netProfit = roundCurrency(m.netProfit);
      }
      m.marginPct =
        m.gross > 0 ? roundCurrency((m.netProfit / m.gross) * 100) : 0;
    });

    const maxMonthGross = Math.max(1, ...months.map((m) => m.gross));
    const total12MonthsGross = roundCurrency(
      months.reduce((acc, m) => acc + m.gross, 0)
    );
    const total12MonthsNet = roundCurrency(
      months.reduce((acc, m) => acc + m.netProfit, 0)
    );
    const total12MonthsOrders = months.reduce(
      (acc, m) => acc + m.ordersCount,
      0
    );

    return {
      months,
      maxMonthGross,
      total12MonthsGross,
      total12MonthsNet,
      total12MonthsOrders,
    };
  }, [orders, products, channelFeeMap, monthlyOpex]);

  // Pedidos Filtrados para a Tabela de Auditoria (Extrato)
  const extractOrders = useMemo(() => {
    return summary.periodOrders.filter((o) => {
      if (extractFilter === "confirmed")
        return CONFIRMED_STATUSES.includes(o.status);
      if (extractFilter === "pending") return o.status === "PENDENTE";
      if (extractFilter === "refunded")
        return REFUNDED_STATUSES.includes(o.status);
      return true;
    });
  }, [summary.periodOrders, extractFilter]);

  // Totais do Rodapé da Tabela de Auditoria
  const extractFooterTotals = useMemo(() => {
    const confirmedInView = extractOrders.filter((o) =>
      CONFIRMED_STATUSES.includes(o.status)
    );
    let revenue = 0;
    let cmvAndFees = 0;
    let shipping = 0;
    let costs = 0;
    let profitBeforeOpex = 0;

    confirmedInView.forEach((o) => {
      const b = summary.orderBreakdowns.get(o.id)!;
      revenue += o.totalAmount;
      cmvAndFees += b.cmv + b.channelFee;
      shipping += b.shippingCost;
      costs += b.totalOrderCosts;
      profitBeforeOpex += b.orderProfit;
    });

    revenue = roundCurrency(revenue);
    cmvAndFees = roundCurrency(cmvAndFees);
    shipping = roundCurrency(shipping);
    costs = roundCurrency(costs);
    profitBeforeOpex = roundCurrency(profitBeforeOpex);

    const includesOpex =
      (extractFilter === "all" || extractFilter === "confirmed") &&
      summary.periodOpex > 0;
    const totalCostsWithOpex = includesOpex
      ? roundCurrency(costs + summary.periodOpex)
      : costs;
    const finalProfit = includesOpex
      ? roundCurrency(profitBeforeOpex - summary.periodOpex)
      : profitBeforeOpex;

    return {
      confirmedCount: confirmedInView.length,
      revenue,
      cmvAndFees,
      shipping,
      costs,
      totalCostsWithOpex,
      profitBeforeOpex,
      finalProfit,
      includesOpex,
    };
  }, [extractOrders, extractFilter, summary]);

  // Exportar Relatório em CSV / Excel
  const handleDownloadCsv = () => {
    const periodLabelMap: Record<PeriodType, string> = {
      today: "Hoje",
      "7days": "Ultimos 7 Dias",
      current: "Este Mes",
      "12months": "Ultimos 12 Meses",
      all: "Todo o Periodo",
    };

    const rows: string[][] = [
      [
        "RELATORIO FINANCEIRO BIA MAKES - DRE E ANALISE GERENCIAL",
        periodLabelMap[selectedPeriod],
        "",
      ],
      ["Data de Emissao", new Date().toLocaleString("pt-BR"), ""],
      [],
      ["INDICADOR", "VALOR (R$)", "PARTICIPACAO (%)"],
      [
        "Faturamento Bruto (Entrou)",
        summary.gross.toFixed(2).replace(".", ","),
        "100,00%",
      ],
      [
        "(-) Custo de Mercadorias Vendidas (CMV)",
        (-summary.totalCmv).toFixed(2).replace(".", ","),
        `${summary.cmvPct.toFixed(2).replace(".", ",")}%`,
      ],
      [
        "(-) Frete das Encomendas (Pago pela Loja)",
        (-summary.totalShippingCost).toFixed(2).replace(".", ","),
        `${summary.shippingPct.toFixed(2).replace(".", ",")}%`,
      ],
      [
        "(-) Comissoes & Taxas dos Canais",
        (-summary.totalFees).toFixed(2).replace(".", ","),
        `${summary.feesPct.toFixed(2).replace(".", ",")}%`,
      ],
      [
        "(=) Margem de Contribuicao",
        summary.contributionMargin.toFixed(2).replace(".", ","),
        `${summary.contributionPct.toFixed(2).replace(".", ",")}%`,
      ],
      [
        "(-) Despesas Operacionais Fixas",
        (-summary.periodOpex).toFixed(2).replace(".", ","),
        `${summary.opexPct.toFixed(2).replace(".", ",")}%`,
      ],
      [
        "(=) Lucro Liquido Real (Sobrou)",
        summary.netProfit.toFixed(2).replace(".", ","),
        `${summary.marginPct.toFixed(2).replace(".", ",")}%`,
      ],
      [],
      [
        "ORIGEM / CANAL DE VENDA",
        "PEDIDOS",
        "RECEITA (R$)",
        "TAXA (%)",
        "LUCRO LIQUIDO (R$)",
      ],
      ...channelBreakdown.map((ch) => [
        `"${ch.name}"`,
        String(ch.count),
        ch.revenue.toFixed(2).replace(".", ","),
        `${ch.feePct.toFixed(1).replace(".", ",")}%`,
        ch.profit.toFixed(2).replace(".", ","),
      ]),
      [],
      [
        "PEDIDO",
        "DATA",
        "CLIENTE",
        "CANAL",
        "TRANSPORTADORA",
        "STATUS",
        "VALOR PAGO (R$)",
        "CMV + TAXAS (R$)",
        "FRETE LOJA (R$)",
        "LUCRO (R$)",
      ],
      ...summary.periodOrders.map((o) => {
        const b = summary.orderBreakdowns.get(o.id)!;
        const isConfirmed = CONFIRMED_STATUSES.includes(o.status);
        return [
          o.orderNumber,
          formatDate(o.createdAt),
          `"${o.customerName.replace(/"/g, '""')}"`,
          getChannelDisplayName(o.channel, channels),
          `"${(o.shippingCarrier || "Correios PAC").replace(/"/g, '""')}"`,
          STATUS_LABELS[o.status] || o.status,
          o.totalAmount.toFixed(2).replace(".", ","),
          roundCurrency(b.cmv + b.channelFee)
            .toFixed(2)
            .replace(".", ","),
          b.shippingCost.toFixed(2).replace(".", ","),
          isConfirmed ? b.orderProfit.toFixed(2).replace(".", ",") : "0,00",
        ];
      }),
    ];

    const csvString = "\uFEFF" + rows.map((r) => r.join(";")).join("\n");
    const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `dre_financeiro_biamakes_${selectedPeriod}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const profitPer100 =
    summary.gross > 0
      ? Math.max(0, roundCurrency((summary.netProfit / summary.gross) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* =====================================================================
          BLOCO 1 — CABEÇALHO + FILTRO DE PERÍODO + BANNER DE PENDENTES
      ===================================================================== */}
      <div className="bg-white p-6 rounded-2xl border border-[#E9D9CD] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#39313A] tracking-tight">
              Financeiro & Resultado (DRE)
            </h2>
            <p className="text-xs text-[#39313A]/75 mt-1">
              Receita confirmada, custos de produtos, fretes pagos às
              transportadoras e lucro líquido no caixa.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#FAF7F8] border border-[#E9D9CD]">
              {(
                [
                  { id: "today", label: "Hoje" },
                  { id: "7days", label: "7 dias" },
                  { id: "current", label: "Este mês" },
                  { id: "12months", label: "12 meses" },
                  { id: "all", label: "Tudo" },
                ] as Array<{ id: PeriodType; label: string }>
              ).map((tab) => {
                const active = selectedPeriod === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedPeriod(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                      active
                        ? "bg-[#7A3F51] text-white"
                        : "text-[#39313A] hover:text-[#7A3F51]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-[#FAF7F8] text-[#7A3F51] border border-[#E9D9CD] text-xs font-semibold flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#7A3F51]" />
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        {summary.allPendingCount > 0 && (
          <div className="px-4 py-2.5 rounded-xl bg-amber-50/70 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>
                <strong className="font-bold tabular-nums">
                  {summary.allPendingCount}{" "}
                  {summary.allPendingCount === 1
                    ? "pedido pendente"
                    : "pedidos pendentes"}
                </strong>{" "}
                aguardando confirmação de pagamento (
                <strong className="font-bold tabular-nums">
                  {formatCurrency(summary.allPendingTotal)}
                </strong>{" "}
                ainda fora do caixa).
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCrmActiveTab("orders")}
              className="px-3 py-1 rounded-lg bg-white hover:bg-amber-100/60 text-amber-900 border border-amber-300 font-semibold transition-colors duration-150 cursor-pointer shrink-0"
            >
              Aprovar em Pedidos →
            </button>
          </div>
        )}
      </div>

      {/* =====================================================================
          BLOCO 2 — OS 3 CARDS DA EQUAÇÃO PRINCIPAL (HERO KPIs)
      ===================================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* 1. QUANTO ENTROU */}
        <div className="bg-white p-6 rounded-2xl border border-[#E9D9CD] flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#39313A]/80">
              1. Quanto entrou (Vendas pagas)
            </span>
            <span className="text-xs font-semibold text-[#7A3F51] tabular-nums">
              {summary.confirmedOrders.length}{" "}
              {summary.confirmedOrders.length === 1 ? "venda" : "vendas"}
            </span>
          </div>

          <div className="text-3xl font-extrabold text-[#7A3F51] tracking-tight tabular-nums">
            {formatCurrency(summary.gross)}
          </div>

          <div className="pt-2 border-t border-[#E9D9CD]/70 flex items-center justify-between text-xs text-[#39313A]/75">
            <span>Ticket médio por pedido</span>
            <span className="font-semibold text-[#39313A] tabular-nums">
              {formatCurrency(summary.ticketAverage)}
            </span>
          </div>
        </div>

        {/* 2. QUANTO CUSTOU */}
        <div className="bg-white p-6 rounded-2xl border border-[#E9D9CD] flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#39313A]/80">
              2. Quanto custou (Produtos, fretes, taxas e fixos)
            </span>
            <span className="text-xs font-semibold text-[#E11D48] tabular-nums">
              {summary.costsPct.toFixed(1)}% da receita
            </span>
          </div>

          <div className="text-3xl font-extrabold text-[#E11D48] tracking-tight tabular-nums">
            -{formatCurrency(summary.totalCosts)}
          </div>

          <div className="pt-2 border-t border-[#E9D9CD]/70 flex items-center justify-between text-xs text-[#39313A]/75 tabular-nums">
            <span>
              CMV {formatCurrency(summary.totalCmv)} · Frete{" "}
              {formatCurrency(summary.totalShippingCost)}
            </span>
            <span>
              Taxas/Fixos{" "}
              {formatCurrency(summary.totalFees + summary.periodOpex)}
            </span>
          </div>
        </div>

        {/* 3. QUANTO SOBROU NO BOLSO (ÚNICO CARD COM SUPERFÍCIE DESTACADA) */}
        <div
          className={`p-6 rounded-2xl flex flex-col justify-between space-y-3 ${
            summary.netProfit >= 0
              ? "bg-emerald-50/60 border border-emerald-300"
              : "bg-rose-50/60 border border-rose-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-semibold ${
                summary.netProfit >= 0 ? "text-[#047857]" : "text-[#E11D48]"
              }`}
            >
              3. Quanto sobrou no bolso (Lucro líquido)
            </span>
            <span
              className={`px-2 py-0.5 rounded-lg text-xs font-bold tabular-nums ${
                summary.netProfit >= 0
                  ? "bg-emerald-100/80 text-[#047857]"
                  : "bg-rose-100/80 text-[#E11D48]"
              }`}
            >
              Margem {summary.marginPct.toFixed(1)}%
            </span>
          </div>

          <div
            className={`text-3xl font-extrabold tracking-tight tabular-nums ${
              summary.netProfit >= 0 ? "text-[#047857]" : "text-[#E11D48]"
            }`}
          >
            {formatCurrency(summary.netProfit)}
          </div>

          <div
            className={`pt-2 border-t flex items-center justify-between text-xs tabular-nums ${
              summary.netProfit >= 0
                ? "border-emerald-200/80 text-emerald-900/80"
                : "border-rose-200/80 text-rose-900/80"
            }`}
          >
            <span>A cada R$ 100,00 vendidos</span>
            <span className="font-bold">
              Sobram {formatCurrency(profitPer100)} limpos
            </span>
          </div>
        </div>
      </div>

      {/* =====================================================================
          BLOCO 3 — GRID ASSIMÉTRICO 7/5: DRE INTEGRADO (7) + CANAIS & 12M (5)
      ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* COLUNA ESQUERDA (7 COLUNAS) — DRE GERENCIAL + BARRA DE R$ 100 */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-[#E9D9CD] flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#39313A]">
                  Demonstrativo de resultado (DRE)
                </h3>
                <p className="text-xs text-[#39313A]/70">
                  Decomposição de cada centavo entre custo de produto, logística,
                  canais e lucro.
                </p>
              </div>
              <span className="text-xs font-semibold text-[#39313A]/70 tabular-nums">
                Base: {formatCurrency(summary.gross)} (100%)
              </span>
            </div>

            {/* BARRA ÚNICA EMPILHADA DE DECOMPOSIÇÃO */}
            <div className="space-y-2">
              <div className="h-3 rounded-full overflow-hidden flex bg-[#FAF7F8] border border-[#E9D9CD]">
                {summary.gross > 0 ? (
                  <>
                    {summary.cmvPct > 0 && (
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, summary.cmvPct))}%`,
                        }}
                        className="bg-[#E11D48] transition-all duration-300"
                        title={`CMV: ${formatCurrency(summary.totalCmv)} (${summary.cmvPct.toFixed(1)}%)`}
                      />
                    )}
                    {summary.shippingPct > 0 && (
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, summary.shippingPct))}%`,
                        }}
                        className="bg-[#EA580C] transition-all duration-300"
                        title={`Frete Loja: ${formatCurrency(summary.totalShippingCost)} (${summary.shippingPct.toFixed(1)}%)`}
                      />
                    )}
                    {summary.feesPct > 0 && (
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, summary.feesPct))}%`,
                        }}
                        className="bg-[#D97706] transition-all duration-300"
                        title={`Taxas Canais: ${formatCurrency(summary.totalFees)} (${summary.feesPct.toFixed(1)}%)`}
                      />
                    )}
                    {summary.opexPct > 0 && (
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, summary.opexPct))}%`,
                        }}
                        className="bg-[#9C5B6F] transition-all duration-300"
                        title={`Gastos Fixos: ${formatCurrency(summary.periodOpex)} (${summary.opexPct.toFixed(1)}%)`}
                      />
                    )}
                    {summary.marginPct > 0 && (
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, summary.marginPct))}%`,
                        }}
                        className="bg-[#047857] transition-all duration-300"
                        title={`Lucro Líquido: ${formatCurrency(summary.netProfit)} (${summary.marginPct.toFixed(1)}%)`}
                      />
                    )}
                  </>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#39313A]/75 tabular-nums">
                {summary.gross > 0 ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#E11D48]" />
                      <span>CMV {summary.cmvPct.toFixed(1)}%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#EA580C]" />
                      <span>Frete {summary.shippingPct.toFixed(1)}%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#D97706]" />
                      <span>Taxas {summary.feesPct.toFixed(1)}%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#9C5B6F]" />
                      <span>Fixos {summary.opexPct.toFixed(1)}%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#047857]">
                      <span className="w-2 h-2 rounded-full bg-[#047857]" />
                      <span>Lucro {summary.marginPct.toFixed(1)}%</span>
                    </span>
                  </div>
                ) : (
                  <span>
                    Nenhuma venda paga registrada neste recorte de período.
                  </span>
                )}
              </div>
            </div>

            {/* LIVRO-RAZÃO DO DRE (7 LINHAS CONTÁBEIS COM HAIRLINE 1PX E BARRA 3PX) */}
            <div className="divide-y divide-[#E9D9CD]/70 border-t border-b border-[#E9D9CD]">
              {/* 1. Receita Bruta */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1 h-5 rounded-full bg-[#7A3F51] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#39313A]">
                      (+) Receita bruta de vendas confirmadas
                    </div>
                    <div className="text-[11px] text-[#39313A]/65 tabular-nums">
                      {summary.confirmedOrders.length} pedidos pagos no período
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-bold text-[#7A3F51]">
                    {formatCurrency(summary.gross)}
                  </div>
                  <div className="text-[11px] text-[#39313A]/60">100,0%</div>
                </div>
              </div>

              {/* 2. CMV */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1 h-5 rounded-full bg-[#E11D48] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#39313A]">
                      (-) Custo dos produtos vendidos (CMV)
                    </div>
                    <div className="text-[11px] text-[#39313A]/65">
                      Custo de reposição das unidades baixadas do estoque
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-semibold text-[#E11D48]">
                    -{formatCurrency(summary.totalCmv)}
                  </div>
                  <div className="text-[11px] text-[#39313A]/60">
                    {summary.cmvPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* 3. Frete Pago pela Loja */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1 h-5 rounded-full bg-[#EA580C] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#39313A]">
                      (-) Frete das encomendas pago pela loja às transportadoras
                    </div>
                    <div className="text-[11px] text-[#39313A]/65 tabular-nums">
                      Média {formatCurrency(summary.averageShippingPerOrder)}/pedido
                      {" · "}
                      {summary.freeShippingSubsidizedCount}{" "}
                      {summary.freeShippingSubsidizedCount === 1
                        ? "pedido com Frete Grátis bancado pela loja"
                        : "pedidos com Frete Grátis bancados pela loja"}{" "}
                      ({formatCurrency(summary.subsidizedFreeShippingTotal)})
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-semibold text-[#EA580C]">
                    -{formatCurrency(summary.totalShippingCost)}
                  </div>
                  <div className="text-[11px] text-[#39313A]/60">
                    {summary.shippingPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* 4. Comissões e Taxas dos Canais */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1 h-5 rounded-full bg-[#D97706] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#39313A]">
                      (-) Comissões e taxas dos canais
                    </div>
                    <div className="text-[11px] text-[#39313A]/65">
                      Tarifas retidas por marketplaces e meios de venda
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-semibold text-[#D97706]">
                    -{formatCurrency(summary.totalFees)}
                  </div>
                  <div className="text-[11px] text-[#39313A]/60">
                    {summary.feesPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* 5. Margem de Contribuição Operacional */}
              <div className="py-3 px-3 -mx-3 bg-[#FAF7F8] flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1 h-5 rounded-full bg-[#7A3F51] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#39313A]">
                      (=) Margem de contribuição operacional
                    </div>
                    <div className="text-[11px] text-[#39313A]/65">
                      Resultado das vendas após produtos, fretes e comissões
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-bold text-[#39313A]">
                    {formatCurrency(summary.contributionMargin)}
                  </div>
                  <div className="text-[11px] text-[#39313A]/60">
                    {summary.contributionPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* 6. Despesas Fixas da Loja (Com Edição Inline) */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1 h-5 rounded-full bg-[#9C5B6F] shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#39313A]">
                        (-) Despesas fixas da loja
                      </span>
                      {!isEditingOpex ? (
                        <button
                          type="button"
                          onClick={handleOpenEditOpex}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FAF7F8] hover:bg-[#FAF0F4] text-[#7A3F51] border border-[#E9D9CD] text-[11px] font-semibold transition-colors duration-150 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar gasto mensal</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="text"
                            value={opexDraft}
                            onChange={(e) => setOpexDraft(e.target.value)}
                            placeholder="Ex: 450,00"
                            className="w-24 px-2 py-1 rounded-lg bg-white border border-[#9C5B6F] text-xs font-semibold text-[#39313A] tabular-nums focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleSaveOpex}
                            className="p-1 rounded-lg bg-[#047857] text-white hover:opacity-90 transition-colors duration-150 cursor-pointer"
                            title="Salvar"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsEditingOpex(false)}
                            className="p-1 rounded-lg bg-[#FAF7F8] text-[#39313A] border border-[#E9D9CD] hover:bg-gray-100 transition-colors duration-150 cursor-pointer"
                            title="Cancelar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] text-[#39313A]/65 tabular-nums">
                      Base mensal configurada: {formatCurrency(monthlyOpex)}/mês
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-semibold text-[#9C5B6F]">
                    -{formatCurrency(summary.periodOpex)}
                  </div>
                  <div className="text-[11px] text-[#39313A]/60">
                    {summary.opexPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 7. Linha Final de Fechamento — Lucro Líquido Real */}
          <div
            className={`p-4 rounded-xl flex items-center justify-between gap-4 ${
              summary.netProfit >= 0
                ? "bg-emerald-50/60 border border-emerald-300"
                : "bg-rose-50/60 border border-rose-300"
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-1 h-6 rounded-full shrink-0 ${
                  summary.netProfit >= 0 ? "bg-[#047857]" : "bg-[#E11D48]"
                }`}
              />
              <div>
                <div
                  className={`text-sm font-bold ${
                    summary.netProfit >= 0 ? "text-[#047857]" : "text-[#E11D48]"
                  }`}
                >
                  (=) Lucro líquido real no bolso
                </div>
                <div className="text-[11px] text-[#39313A]/75 tabular-nums">
                  Reconciliado com {summary.confirmedOrders.length} pedidos
                  confirmados
                </div>
              </div>
            </div>

            <div className="text-right tabular-nums">
              <div
                className={`text-xl font-extrabold ${
                  summary.netProfit >= 0 ? "text-[#047857]" : "text-[#E11D48]"
                }`}
              >
                {formatCurrency(summary.netProfit)}
              </div>
              <div
                className={`text-[11px] font-semibold ${
                  summary.netProfit >= 0 ? "text-[#047857]" : "text-[#E11D48]"
                }`}
              >
                Margem líquida: {summary.marginPct.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>

        {/* COLUNA DIREITA (5 COLUNAS) — 2 CARDS COMPACTOS EMPILHADOS */}
        <div className="lg:col-span-5 space-y-5 flex flex-col justify-between">
          {/* CARD SUPERIOR — DESEMPENHO POR CANAL DE VENDA */}
          <div className="bg-white p-6 rounded-2xl border border-[#E9D9CD] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#39313A]">
                  Desempenho por canal de venda
                </h3>
                <p className="text-xs text-[#39313A]/70">
                  Receita, taxa retida e lucro líquido deixado por canal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowZeroChannels((prev) => !prev)}
                className="px-2.5 py-1 rounded-lg bg-[#FAF7F8] hover:bg-[#FAF0F4] text-[#7A3F51] border border-[#E9D9CD] text-[11px] font-semibold transition-colors duration-150 cursor-pointer shrink-0"
              >
                {showZeroChannels
                  ? "Ocultar sem vendas"
                  : "Mostrar canais sem vendas"}
              </button>
            </div>

            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {visibleChannels.map((ch) => (
                <div
                  key={ch.code}
                  className="p-3 rounded-xl bg-[#FAF7F8] border border-[#E9D9CD] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {renderChannelIcon(ch.code)}
                      <span className="font-bold text-[#39313A] truncate">
                        {ch.name}
                      </span>
                      <span className="text-[11px] text-[#39313A]/60 tabular-nums shrink-0">
                        ({ch.count}) · taxa {ch.feePct.toFixed(1)}%
                      </span>
                    </div>
                    <span className="font-bold text-[#7A3F51] tabular-nums shrink-0">
                      {formatCurrency(ch.revenue)}
                    </span>
                  </div>

                  <div className="h-1.5 rounded-full bg-white border border-[#E9D9CD]/80 overflow-hidden">
                    <div
                      style={{
                        width: `${Math.min(100, Math.max(0, ch.sharePct))}%`,
                        backgroundColor: ch.color,
                      }}
                      className="h-full rounded-full transition-all duration-300"
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#39313A]/75 tabular-nums">
                    <span>Participação: {ch.sharePct.toFixed(1)}%</span>
                    <span className="font-semibold text-[#047857]">
                      Lucro limpo: {formatCurrency(ch.profit)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* CARD INFERIOR — EVOLUÇÃO MENSAL (ÚLTIMOS 12 MESES) */}
          <div className="bg-white p-6 rounded-2xl border border-[#E9D9CD] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#39313A]">
                  Evolução mensal (Últimos 12 meses)
                </h3>
                <p className="text-xs text-[#39313A]/70">
                  Comparativo entre faturamento bruto e lucro líquido.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#39313A]/75">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#7A3F51]" />
                  <span>Receita</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#047857]" />
                  <span>Lucro</span>
                </span>
              </div>
            </div>

            {/* Gráfico de Colunas Pareadas */}
            <div className="p-3 rounded-xl bg-[#FAF7F8] border border-[#E9D9CD] space-y-2">
              <div className="h-32 flex items-end justify-between gap-1.5 pt-4">
                {monthlyHistory.months.map((m, idx) => {
                  const grossHeightPct =
                    monthlyHistory.maxMonthGross > 0 && m.gross > 0
                      ? Math.max(
                          8,
                          Math.round(
                            (m.gross / monthlyHistory.maxMonthGross) * 100
                          )
                        )
                      : 4;
                  const netHeightPct =
                    monthlyHistory.maxMonthGross > 0 && m.netProfit > 0
                      ? Math.max(
                          6,
                          Math.round(
                            (m.netProfit / monthlyHistory.maxMonthGross) * 100
                          )
                        )
                      : 2;
                  const isHovered = hoveredMonthIndex === idx;

                  return (
                    <div
                      key={m.key}
                      onMouseEnter={() => setHoveredMonthIndex(idx)}
                      onMouseLeave={() => setHoveredMonthIndex(null)}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1 cursor-pointer"
                    >
                      <div className="w-full h-full flex items-end justify-center gap-0.5">
                        <div
                          style={{ height: `${grossHeightPct}%` }}
                          className={`w-2 rounded-t transition-all duration-300 ${
                            m.gross > 0
                              ? isHovered
                                ? "bg-[#7A3F51]"
                                : "bg-[#7A3F51]/80"
                              : "bg-[#E9D9CD]/60"
                          }`}
                        />
                        <div
                          style={{ height: `${netHeightPct}%` }}
                          className={`w-2 rounded-t transition-all duration-300 ${
                            m.netProfit > 0
                              ? isHovered
                                ? "bg-[#047857]"
                                : "bg-[#047857]/85"
                              : "bg-[#E9D9CD]/40"
                          }`}
                        />
                      </div>
                      <span className="text-[10px] text-[#39313A]/70 tabular-nums">
                        {m.label.split("/")[0]}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Tooltip / Detalhe do Mês em Hover ou Acumulado 12M */}
              <div className="pt-2 border-t border-[#E9D9CD]/80 flex items-center justify-between text-[11px] text-[#39313A] tabular-nums">
                {hoveredMonthIndex !== null &&
                monthlyHistory.months[hoveredMonthIndex] ? (
                  <>
                    <span className="font-semibold">
                      {monthlyHistory.months[hoveredMonthIndex].label} (
                      {monthlyHistory.months[hoveredMonthIndex].ordersCount}{" "}
                      pedidos)
                    </span>
                    <span>
                      Receita{" "}
                      <strong className="text-[#7A3F51]">
                        {formatCurrency(
                          monthlyHistory.months[hoveredMonthIndex].gross
                        )}
                      </strong>{" "}
                      · Lucro{" "}
                      <strong className="text-[#047857]">
                        {formatCurrency(
                          monthlyHistory.months[hoveredMonthIndex].netProfit
                        )}
                      </strong>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[#39313A]/75">
                      Acumulado 12 meses ({monthlyHistory.total12MonthsOrders}{" "}
                      pedidos)
                    </span>
                    <span>
                      Receita{" "}
                      <strong className="text-[#7A3F51]">
                        {formatCurrency(monthlyHistory.total12MonthsGross)}
                      </strong>{" "}
                      · Lucro{" "}
                      <strong className="text-[#047857]">
                        {formatCurrency(monthlyHistory.total12MonthsNet)}
                      </strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          BLOCO 4 — EXTRATO AUDITÁVEL DE PEDIDOS (RECONCILIAÇÃO CENTAVO POR CENTAVO)
      ===================================================================== */}
      <div className="bg-white p-6 rounded-2xl border border-[#E9D9CD] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#39313A]">
              Extrato auditável de pedidos
            </h3>
            <p className="text-xs text-[#39313A]/70">
              Reconciliação individual por encomenda: valor pago, CMV, taxa de
              canal, frete real pago à transportadora e lucro líquido.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[#FAF7F8] border border-[#E9D9CD] flex-wrap gap-1">
            {(
              [
                {
                  id: "all",
                  label: `Todos (${summary.periodOrders.length})`,
                },
                {
                  id: "confirmed",
                  label: `Confirmados (${summary.confirmedOrders.length})`,
                },
                {
                  id: "pending",
                  label: `Pendentes (${summary.pendingOrders.length})`,
                },
                {
                  id: "refunded",
                  label: `Cancelados/Devolvidos (${summary.refundedOrders.length})`,
                },
              ] as Array<{ id: ExtractFilterType; label: string }>
            ).map((f) => {
              const active = extractFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setExtractFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer ${
                    active
                      ? "bg-[#7A3F51] text-white"
                      : "text-[#39313A] hover:text-[#7A3F51]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E9D9CD]">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-[#FAF7F8] border-b border-[#E9D9CD] text-[#39313A]/75">
              <tr>
                <th className="py-3 px-4 font-semibold">Pedido & Data</th>
                <th className="py-3 px-4 font-semibold">Cliente & Canal</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Valor Pago
                </th>
                <th className="py-3 px-4 font-semibold text-right">
                  CMV + Taxa Canal
                </th>
                <th className="py-3 px-4 font-semibold text-right">
                  Frete Loja
                </th>
                <th className="py-3 px-4 font-semibold text-right">
                  Lucro Limpo
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9D9CD]/70">
              {extractOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 px-4 text-center text-xs text-[#39313A]/60"
                  >
                    Nenhum pedido encontrado para este filtro e período.
                  </td>
                </tr>
              ) : (
                extractOrders.map((order) => {
                  const b = summary.orderBreakdowns.get(order.id)!;
                  const isConfirmed = CONFIRMED_STATUSES.includes(order.status);
                  const isRefunded = REFUNDED_STATUSES.includes(order.status);
                  const customerShip =
                    typeof order.shippingAmount === "number"
                      ? order.shippingAmount
                      : 0;
                  const isFreeSubsidized =
                    customerShip === 0 || Boolean(order.isFreeShippingSubsidized);

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#FAF7F8] transition-colors duration-150"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#7A3F51]">
                          {order.orderNumber}
                        </div>
                        <div className="text-[11px] text-[#39313A]/60">
                          {formatDate(order.createdAt)}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#39313A]">
                          {order.customerName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-[#39313A]/65 mt-0.5">
                          {renderChannelIcon(order.channel)}
                          <span>
                            {getChannelDisplayName(order.channel, channels)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${
                            isConfirmed
                              ? "bg-emerald-50 text-[#047857] border border-emerald-200"
                              : isRefunded
                                ? "bg-rose-50 text-[#E11D48] border border-rose-200"
                                : "bg-amber-50 text-[#D97706] border border-amber-200"
                          }`}
                        >
                          {STATUS_LABELS[order.status] || order.status}
                        </span>
                      </td>

                      <td
                        className={`py-3 px-4 text-right font-semibold ${
                          isRefunded
                            ? "line-through text-[#39313A]/45"
                            : "text-[#7A3F51]"
                        }`}
                      >
                        {formatCurrency(order.totalAmount)}
                      </td>

                      <td className="py-3 px-4 text-right text-[#E11D48] font-semibold">
                        {isConfirmed ? (
                          <div>
                            <div>
                              -{formatCurrency(b.cmv + b.channelFee)}
                            </div>
                            <div className="text-[10px] text-[#39313A]/55 font-normal">
                              CMV {formatCurrency(b.cmv)} · Taxa{" "}
                              {formatCurrency(b.channelFee)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#39313A]/40">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {isConfirmed ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-[#EA580C]">
                              -{formatCurrency(b.shippingCost)}
                            </div>
                            <div className="flex items-center justify-end gap-1 text-[10px] text-[#39313A]/60">
                              <span className="truncate max-w-[120px]">
                                {order.shippingCarrier || "Correios PAC"}
                              </span>
                              {isFreeSubsidized && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold">
                                  Frete Grátis
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#39313A]/40">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {isConfirmed ? (
                          <span
                            className={`font-bold ${
                              b.orderProfit >= 0
                                ? "text-[#047857]"
                                : "text-[#E11D48]"
                            }`}
                          >
                            {formatCurrency(b.orderProfit)}
                          </span>
                        ) : isRefunded ? (
                          <span className="text-[11px] font-semibold text-[#E11D48]">
                            Estornado
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-[#D97706]">
                            Aguardando
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            <tfoot className="bg-[#FAF7F8] border-t border-[#E9D9CD]">
              <tr>
                <td colSpan={3} className="py-3 px-4 font-bold text-[#39313A]">
                  Subtotal dos pedidos confirmados ({extractFooterTotals.confirmedCount})
                </td>
                <td className="py-3 px-4 text-right font-bold text-[#7A3F51]">
                  {formatCurrency(extractFooterTotals.revenue)}
                </td>
                <td className="py-3 px-4 text-right font-semibold text-[#E11D48]">
                  -{formatCurrency(extractFooterTotals.cmvAndFees)}
                </td>
                <td className="py-3 px-4 text-right font-semibold text-[#EA580C]">
                  -{formatCurrency(extractFooterTotals.shipping)}
                </td>
                <td className="py-3 px-4 text-right font-bold text-[#39313A]">
                  {formatCurrency(extractFooterTotals.profitBeforeOpex)}
                </td>
              </tr>

              {extractFooterTotals.includesOpex && (
                <tr className="border-t border-[#E9D9CD]/70 text-[#39313A]/80">
                  <td colSpan={6} className="py-2.5 px-4 font-semibold">
                    (-) Despesas fixas operacionais do período
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-[#9C5B6F]">
                    -{formatCurrency(summary.periodOpex)}
                  </td>
                </tr>
              )}

              <tr className="border-t border-[#E9D9CD] bg-emerald-50/40">
                <td
                  colSpan={6}
                  className="py-3 px-4 font-bold text-[#047857]"
                >
                  (=) Lucro líquido real reconciliado no caixa
                </td>
                <td
                  className={`py-3 px-4 text-right text-sm font-extrabold ${
                    extractFooterTotals.finalProfit >= 0
                      ? "text-[#047857]"
                      : "text-[#E11D48]"
                  }`}
                >
                  {formatCurrency(extractFooterTotals.finalProfit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
