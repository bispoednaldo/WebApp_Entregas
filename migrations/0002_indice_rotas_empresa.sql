-- Consultas por empresa deixam de varrer todas as rotas do período.
CREATE INDEX IF NOT EXISTS idx_rotas_emp ON dia_rotas(emp_id, data);
