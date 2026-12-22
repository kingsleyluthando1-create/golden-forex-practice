#property strict
#property version   "1.00"
#property description "Golden trend/support-resistance price-action EA. Start in demo mode."

#include <Trade/Trade.mqh>

enum ENUM_GOLDEN_RUN_MODE
{
   GOLDEN_SIGNALS_ONLY = 0,
   GOLDEN_DEMO_ONLY = 1,
   GOLDEN_LIVE_ALLOWED = 2
};

input ENUM_GOLDEN_RUN_MODE RunMode = GOLDEN_DEMO_ONLY;
input bool ConfirmLiveTrading = false;
input double RiskPercent = 0.5;
input double RewardRiskMinimum = 2.0;
input int FastEMAPeriod = 50;
input int SlowEMAPeriod = 200;
input int ATRPeriod = 14;
input int SwingLookbackBars = 30;
input double SupportResistanceATR = 0.35;
input double StopBufferATR = 0.10;
input double MaximumSpreadATR = 0.10;
input int MaximumConsecutiveLosses = 2;
input ulong MagicNumber = 22122601;
input int DeviationPoints = 20;

CTrade trade;

int fastEMAHandle = INVALID_HANDLE;
int slowEMAHandle = INVALID_HANDLE;
int atrHandle = INVALID_HANDLE;
datetime lastBarTime = 0;
string lossCountKey;
string pausedKey;
string resetButtonName = "GoldenResetLossPause";
bool pauseNoticeShown = false;

bool IsRealAccount()
{
   return AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL;
}

bool IsTradingAllowedForAccount()
{
   if(RunMode == GOLDEN_SIGNALS_ONLY)
      return false;

   if(IsRealAccount())
   {
      if(RunMode != GOLDEN_LIVE_ALLOWED || !ConfirmLiveTrading)
         return false;
   }
   else if(RunMode == GOLDEN_LIVE_ALLOWED)
   {
      return false;
   }

   return true;
}

int ConsecutiveLosses()
{
   if(!GlobalVariableCheck(lossCountKey))
      return 0;
   return (int)GlobalVariableGet(lossCountKey);
}

bool IsLossPaused()
{
   return GlobalVariableCheck(pausedKey) && GlobalVariableGet(pausedKey) > 0.5;
}

void SetLossState(const int losses, const bool paused)
{
   GlobalVariableSet(lossCountKey, (double)losses);
   GlobalVariableSet(pausedKey, paused ? 1.0 : 0.0);
}

bool HasGoldenPosition()
{
   for(int index = PositionsTotal() - 1; index >= 0; --index)
   {
      ulong ticket = PositionGetTicket(index);
      if(ticket == 0)
         continue;

      if((ulong)PositionGetInteger(POSITION_MAGIC) == MagicNumber)
         return true;
   }
   return false;
}

bool HasPositionOnCurrentSymbol()
{
   for(int index = PositionsTotal() - 1; index >= 0; --index)
   {
      ulong ticket = PositionGetTicket(index);
      if(ticket == 0)
         continue;

      if(PositionGetString(POSITION_SYMBOL) == _Symbol)
         return true;
   }
   return false;
}

bool FindRecentSwing(const MqlRates &rates[], const int count, const bool findLow, double &level)
{
   int lastShift = (int)MathMin(SwingLookbackBars + 2, count - 3);
   for(int shift = 3; shift <= lastShift; ++shift)
   {
      bool isSwing = true;
      double candidate = findLow ? rates[shift].low : rates[shift].high;

      for(int offset = 1; offset <= 2; ++offset)
      {
         if(findLow)
         {
            if(candidate >= rates[shift - offset].low || candidate >= rates[shift + offset].low)
               isSwing = false;
         }
         else
         {
            if(candidate <= rates[shift - offset].high || candidate <= rates[shift + offset].high)
               isSwing = false;
         }
      }

      if(isSwing)
      {
         level = candidate;
         return true;
      }
   }
   return false;
}

bool BullishConfirmation(const MqlRates &signal, const MqlRates &previous)
{
   bool engulfing = signal.close > signal.open
                    && previous.close < previous.open
                    && signal.open <= previous.close
                    && signal.close >= previous.open;

   double range = signal.high - signal.low;
   double body = MathAbs(signal.close - signal.open);
   double lowerWick = MathMin(signal.open, signal.close) - signal.low;
   double upperWick = signal.high - MathMax(signal.open, signal.close);
   bool pinBar = range > 0.0
                 && body > 0.0
                 && body <= range * 0.30
                 && lowerWick >= body * 2.0
                 && upperWick <= body;
   return engulfing || pinBar;
}

bool BearishConfirmation(const MqlRates &signal, const MqlRates &previous)
{
   bool engulfing = signal.close < signal.open
                    && previous.close > previous.open
                    && signal.open >= previous.close
                    && signal.close <= previous.open;

   double range = signal.high - signal.low;
   double body = MathAbs(signal.close - signal.open);
   double lowerWick = MathMin(signal.open, signal.close) - signal.low;
   double upperWick = signal.high - MathMax(signal.open, signal.close);
   bool pinBar = range > 0.0
                 && body > 0.0
                 && body <= range * 0.30
                 && upperWick >= body * 2.0
                 && lowerWick <= body;
   return engulfing || pinBar;
}

double NormalizeVolumeDown(const double rawVolume)
{
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double minimum = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double maximum = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(step <= 0.0 || minimum <= 0.0 || maximum <= 0.0)
      return 0.0;

   double volume = MathFloor(rawVolume / step + 1e-9) * step;
   volume = MathMin(volume, maximum);
   volume = NormalizeDouble(volume, 8);
   if(volume < minimum)
      return 0.0;
   return volume;
}

bool RiskBasedVolume(const ENUM_ORDER_TYPE orderType,
                     const double entry,
                     const double stop,
                     double &volume)
{
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   double riskMoney = equity * MathMin(RiskPercent, 0.5) / 100.0;
   double oneLotResult = 0.0;

   if(equity <= 0.0 || riskMoney <= 0.0)
      return false;

   if(!OrderCalcProfit(orderType, _Symbol, 1.0, entry, stop, oneLotResult))
      return false;

   double oneLotLoss = MathAbs(oneLotResult);
   if(oneLotLoss <= 0.0)
      return false;

   volume = NormalizeVolumeDown(riskMoney / oneLotLoss);
   if(volume <= 0.0)
      return false;

   double actualRisk = 0.0;
   if(!OrderCalcProfit(orderType, _Symbol, volume, entry, stop, actualRisk))
      return false;

   return MathAbs(actualRisk) <= riskMoney + 0.01;
}

bool BrokerAllowsStops(const double entry, const double stop, const double target)
{
   double point = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   long stopLevel = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL);
   if(point <= 0.0)
      return false;

   double minimumDistance = (double)stopLevel * point;
   if(MathAbs(entry - stop) < minimumDistance || MathAbs(entry - target) < minimumDistance)
   {
      Print("Golden: skipped signal; stop/target is inside the broker's minimum stop distance.");
      return false;
   }
   return true;
}

void TryOpenTrade(const bool isBuy, const double swing, const double atr)
{
   if(IsLossPaused())
   {
      if(!pauseNoticeShown)
      {
         Print("Golden: paused after ", ConsecutiveLosses(),
               " consecutive losing trades. Press RESET LOSS PAUSE on the chart to resume.");
         pauseNoticeShown = true;
      }
      return;
   }

   if(HasGoldenPosition() || HasPositionOnCurrentSymbol())
      return;

   if(!IsTradingAllowedForAccount())
   {
      Print("Golden signal only: ", isBuy ? "BUY" : "SELL",
            " setup detected. Live orders are disabled by RunMode/ConfirmLiveTrading.");
      return;
   }

   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
   {
      Print("Golden: trading is not enabled in the MT5 terminal or EA settings.");
      return;
   }

   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick))
      return;

   double spread = tick.ask - tick.bid;
   if(atr <= 0.0 || spread > atr * MaximumSpreadATR)
   {
      Print("Golden: skipped signal; spread is too large relative to ATR.");
      return;
   }

   double entry = isBuy ? tick.ask : tick.bid;
   double stopBuffer = atr * StopBufferATR;
   double stop = isBuy ? swing - stopBuffer : swing + stopBuffer;
   if((isBuy && stop >= entry) || (!isBuy && stop <= entry))
   {
      Print("Golden: skipped signal; the swing-based stop is on the wrong side of entry.");
      return;
   }

   double riskDistance = MathAbs(entry - stop);
   double target = isBuy
                   ? entry + riskDistance * MathMax(RewardRiskMinimum, 2.0)
                   : entry - riskDistance * MathMax(RewardRiskMinimum, 2.0);
   entry = NormalizeDouble(entry, _Digits);
   stop = NormalizeDouble(stop, _Digits);
   target = NormalizeDouble(target, _Digits);

   if(!BrokerAllowsStops(entry, stop, target))
      return;

   double volume = 0.0;
   ENUM_ORDER_TYPE orderType = isBuy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   if(!RiskBasedVolume(orderType, entry, stop, volume))
   {
      Print("Golden: skipped signal; could not calculate a valid volume within the 0.5% risk cap.");
      return;
   }

   bool sent = isBuy
               ? trade.Buy(volume, _Symbol, 0.0, stop, target, "Golden trend-support BUY")
               : trade.Sell(volume, _Symbol, 0.0, stop, target, "Golden trend-resistance SELL");

   uint retcode = trade.ResultRetcode();
   if(sent && (retcode == TRADE_RETCODE_DONE
               || retcode == TRADE_RETCODE_DONE_PARTIAL
               || retcode == TRADE_RETCODE_PLACED))
   {
      Print("Golden: ", isBuy ? "BUY" : "SELL", " sent on ", _Symbol,
            "; volume=", DoubleToString(volume, 8),
            "; SL=", DoubleToString(stop, _Digits),
            "; TP=", DoubleToString(target, _Digits),
            "; estimated risk <= ", DoubleToString(RiskPercent, 2), "% of equity.");
   }
   else
   {
      Print("Golden: order was not confirmed. Retcode=", retcode,
            " (", trade.ResultRetcodeDescription(), ").");
   }
}

void EvaluateClosedBar()
{
   int neededBars = SlowEMAPeriod + 5 > SwingLookbackBars + 8
                    ? SlowEMAPeriod + 5
                    : SwingLookbackBars + 8;
   MqlRates rates[];
   ArraySetAsSeries(rates, true);
   int copiedRates = CopyRates(_Symbol, _Period, 0, neededBars, rates);
   if(copiedRates < SwingLookbackBars + 6)
      return;

   double fast[];
   double slow[];
   double atrValues[];
   ArraySetAsSeries(fast, true);
   ArraySetAsSeries(slow, true);
   ArraySetAsSeries(atrValues, true);
   if(CopyBuffer(fastEMAHandle, 0, 1, 1, fast) != 1
      || CopyBuffer(slowEMAHandle, 0, 1, 1, slow) != 1
      || CopyBuffer(atrHandle, 0, 1, 1, atrValues) != 1)
      return;

   double support = 0.0;
   double resistance = 0.0;
   bool hasSupport = FindRecentSwing(rates, copiedRates, true, support);
   bool hasResistance = FindRecentSwing(rates, copiedRates, false, resistance);
   double atr = atrValues[0];
   if(atr <= 0.0)
      return;

   bool uptrend = fast[0] > slow[0] && rates[1].close > fast[0];
   bool downtrend = fast[0] < slow[0] && rates[1].close < fast[0];
   bool atSupport = hasSupport && MathAbs(rates[1].low - support) <= atr * SupportResistanceATR;
   bool atResistance = hasResistance && MathAbs(resistance - rates[1].high) <= atr * SupportResistanceATR;
   bool bullish = BullishConfirmation(rates[1], rates[2]);
   bool bearish = BearishConfirmation(rates[1], rates[2]);

   if(uptrend && atSupport && bullish)
   {
      Print("Golden: confirmed BUY setup on ", _Symbol, " ", EnumToString(_Period),
            "; support=", DoubleToString(support, _Digits), ".");
      Alert("Golden BUY setup: ", _Symbol, " ", EnumToString(_Period),
            " | support + bullish candle confirmation");
      TryOpenTrade(true, MathMin(support, rates[1].low), atr);
   }
   else if(downtrend && atResistance && bearish)
   {
      Print("Golden: confirmed SELL setup on ", _Symbol, " ", EnumToString(_Period),
            "; resistance=", DoubleToString(resistance, _Digits), ".");
      Alert("Golden SELL setup: ", _Symbol, " ", EnumToString(_Period),
            " | resistance + bearish candle confirmation");
      TryOpenTrade(false, MathMax(resistance, rates[1].high), atr);
   }
}

void CreateResetButton()
{
   if(ObjectFind(0, resetButtonName) >= 0)
      ObjectDelete(0, resetButtonName);

   if(ObjectCreate(0, resetButtonName, OBJ_BUTTON, 0, 0, 0))
   {
      ObjectSetInteger(0, resetButtonName, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, resetButtonName, OBJPROP_XDISTANCE, 12);
      ObjectSetInteger(0, resetButtonName, OBJPROP_YDISTANCE, 24);
      ObjectSetInteger(0, resetButtonName, OBJPROP_XSIZE, 170);
      ObjectSetInteger(0, resetButtonName, OBJPROP_YSIZE, 24);
      ObjectSetString(0, resetButtonName, OBJPROP_TEXT, "RESET LOSS PAUSE");
      ObjectSetInteger(0, resetButtonName, OBJPROP_SELECTABLE, false);
      ChartRedraw(0);
   }
}

int OnInit()
{
   if(RiskPercent <= 0.0 || RiskPercent > 0.5
      || RewardRiskMinimum < 2.0
      || FastEMAPeriod <= 0 || SlowEMAPeriod <= FastEMAPeriod
      || ATRPeriod <= 0 || SwingLookbackBars < 5
      || SupportResistanceATR <= 0.0 || StopBufferATR < 0.0
      || MaximumSpreadATR <= 0.0 || MaximumConsecutiveLosses < 1)
   {
      Print("Golden: invalid inputs. Risk must be <=0.5%, reward/risk >=2, and slow EMA > fast EMA.");
      return INIT_PARAMETERS_INCORRECT;
   }

   string accountPart = StringFormat("%I64d", AccountInfoInteger(ACCOUNT_LOGIN));
   string magicPart = StringFormat("%I64d", (long)MagicNumber);
   lossCountKey = "GdL_" + accountPart + "_" + magicPart;
   pausedKey = "GdP_" + accountPart + "_" + magicPart;
   if(!GlobalVariableCheck(lossCountKey))
      GlobalVariableSet(lossCountKey, 0.0);
   if(!GlobalVariableCheck(pausedKey))
      GlobalVariableSet(pausedKey, 0.0);

   fastEMAHandle = iMA(_Symbol, _Period, FastEMAPeriod, 0, MODE_EMA, PRICE_CLOSE);
   slowEMAHandle = iMA(_Symbol, _Period, SlowEMAPeriod, 0, MODE_EMA, PRICE_CLOSE);
   atrHandle = iATR(_Symbol, _Period, ATRPeriod);
   if(fastEMAHandle == INVALID_HANDLE || slowEMAHandle == INVALID_HANDLE || atrHandle == INVALID_HANDLE)
   {
      Print("Golden: could not initialize indicator handles.");
      return INIT_FAILED;
   }

   trade.SetExpertMagicNumber(MagicNumber);
   trade.SetDeviationInPoints(DeviationPoints);
   trade.SetTypeFillingBySymbol(_Symbol);
   CreateResetButton();

   if(IsRealAccount() && (RunMode != GOLDEN_LIVE_ALLOWED || !ConfirmLiveTrading))
      Print("Golden is attached to a REAL account, but order placement is BLOCKED. ",
            "This EA defaults to demo-only. Change both live controls only after testing.");
   else
      Print("Golden initialized on ", _Symbol, " ", EnumToString(_Period),
            "; run mode=", EnumToString(RunMode),
            "; consecutive losses=", ConsecutiveLosses(),
            "; paused=", IsLossPaused() ? "yes" : "no", ".");

   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   if(fastEMAHandle != INVALID_HANDLE)
      IndicatorRelease(fastEMAHandle);
   if(slowEMAHandle != INVALID_HANDLE)
      IndicatorRelease(slowEMAHandle);
   if(atrHandle != INVALID_HANDLE)
      IndicatorRelease(atrHandle);
   ObjectDelete(0, resetButtonName);
   Comment("");
}

void OnTick()
{
   datetime currentBar = iTime(_Symbol, _Period, 0);
   if(currentBar == 0 || currentBar == lastBarTime)
      return;
   lastBarTime = currentBar;
   EvaluateClosedBar();
}

void OnTradeTransaction(const MqlTradeTransaction &transaction,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result)
{
   if(transaction.type != TRADE_TRANSACTION_DEAL_ADD || transaction.deal == 0)
      return;
   if(!HistoryDealSelect(transaction.deal))
      return;
   if((ulong)HistoryDealGetInteger(transaction.deal, DEAL_MAGIC) != MagicNumber)
      return;

   long entryType = HistoryDealGetInteger(transaction.deal, DEAL_ENTRY);
   if(entryType != DEAL_ENTRY_OUT && entryType != DEAL_ENTRY_OUT_BY)
      return;

   double netResult = HistoryDealGetDouble(transaction.deal, DEAL_PROFIT)
                      + HistoryDealGetDouble(transaction.deal, DEAL_SWAP)
                      + HistoryDealGetDouble(transaction.deal, DEAL_COMMISSION)
                      + HistoryDealGetDouble(transaction.deal, DEAL_FEE);
   int losses = ConsecutiveLosses();
   bool paused = IsLossPaused();

   if(netResult < -0.01)
   {
      ++losses;
      if(losses >= MaximumConsecutiveLosses)
      {
         paused = true;
         Print("Golden: loss limit reached. New entries are paused until RESET LOSS PAUSE is pressed.");
      }
   }
   else
   {
      losses = 0;
   }

   SetLossState(losses, paused);
}

void OnChartEvent(const int id,
                  const long &lparam,
                  const double &dparam,
                  const string &sparam)
{
   if(id == CHARTEVENT_OBJECT_CLICK && sparam == resetButtonName)
   {
      SetLossState(0, false);
      pauseNoticeShown = false;
      ObjectSetInteger(0, resetButtonName, OBJPROP_STATE, false);
      Print("Golden: loss pause reset manually. Check conditions before allowing another trade.");
      ChartRedraw(0);
   }
}
