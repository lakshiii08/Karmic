import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

export interface SlicePoint {
  label: string;
  value: number;
  color: string;
}

export default function DistributionPieChart({
  data,
  valueFormatter,
  height = 240,
}: {
  data: SlicePoint[];
  valueFormatter?: (value: number) => string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="label" innerRadius={55} outerRadius={85} paddingAngle={2}>
          {data.map((slice) => (
            <Cell key={slice.label} fill={slice.color} stroke="white" strokeWidth={2} />
          ))}
        </Pie>
        <Tooltip
          formatter={(value: number) => (valueFormatter ? valueFormatter(value) : value)}
          contentStyle={{ borderRadius: 12, border: '1px solid #eceef1', fontSize: 13 }}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 12, color: '#525f6f' }}
          formatter={(value) => <span className="text-ink-600">{value}</span>}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
